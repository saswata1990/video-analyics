import cv2
import os
import time
import threading
import asyncio
from datetime import datetime
from contextlib import asynccontextmanager
from typing import List

from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from sqlalchemy import create_engine, Column, Integer, String, JSON
from sqlalchemy.orm import sessionmaker, declarative_base

from shapely.geometry import Point, Polygon
from ultralytics import YOLO

import smtplib
from email.message import EmailMessage

from fastapi.staticfiles import StaticFiles



# -----------------------------
# CONFIG
# -----------------------------
DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/geofencing"

EMAIL_SENDER = "your_email@gmail.com"
EMAIL_PASSWORD = "your_app_password"
EMAIL_RECEIVER = "receiver@gmail.com"

os.makedirs("alerts", exist_ok=True)

# -----------------------------
# DB SETUP
# -----------------------------
engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(bind=engine)
Base = declarative_base()

class Camera(Base):
    __tablename__ = "cameras"
    id = Column(Integer, primary_key=True)
    name = Column(String)
    rtsp_url = Column(String)

class Zone(Base):
    __tablename__ = "zones"
    id = Column(Integer, primary_key=True)
    camera_id = Column(Integer)
    points = Column(JSON)

class Alert(Base):
    __tablename__ = "alerts"
    id = Column(Integer, primary_key=True)
    camera_id = Column(Integer)
    image_path = Column(String)

Base.metadata.create_all(bind=engine)

# -----------------------------
# REQUEST MODELS
# -----------------------------
class CameraRequest(BaseModel):
    name: str
    rtsp_url: str

class PointModel(BaseModel):
    x: float
    y: float

class ZoneRequest(BaseModel):
    camera_id: int
    points: List[PointModel]

# -----------------------------
# EMAIL
# -----------------------------
def send_email(image_path):
    try:
        msg = EmailMessage()
        msg["Subject"] = "🚨 Intrusion Alert"
        msg["From"] = EMAIL_SENDER
        msg["To"] = EMAIL_RECEIVER
        msg.set_content("Intrusion detected")

        with open(image_path, "rb") as f:
            msg.add_attachment(f.read(), maintype="image", subtype="jpeg", filename="alert.jpg")

        with smtplib.SMTP_SSL("smtp.gmail.com", 465) as smtp:
            smtp.login(EMAIL_SENDER, EMAIL_PASSWORD)
            smtp.send_message(msg)

    except Exception as e:
        print("Email error:", e)

# -----------------------------
# WEBSOCKET MANAGER
# -----------------------------
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self.active_connections.append(ws)

    def disconnect(self, ws: WebSocket):
        self.active_connections.remove(ws)

    async def broadcast(self, msg: dict):
        for conn in self.active_connections:
            await conn.send_json(msg)

ws_manager = ConnectionManager()

# -----------------------------
# CAMERA MANAGER
# -----------------------------
class CameraManager:
    def __init__(self):
        self.active_cameras = {}
        self.stop_flags = {}
        self.latest_frames = {}
        self.frame_locks = {}
        self.intrusion_flags = {}

        self.lock = threading.Lock()
        self.model = YOLO("yolov8n.pt")

    def start_camera(self, camera):
        with self.lock:
            if camera.id in self.active_cameras:
                return

            stop_flag = {"stop": False}
            self.stop_flags[camera.id] = stop_flag
            self.frame_locks[camera.id] = threading.Lock()

            t = threading.Thread(
                target=self.run_camera,
                args=(camera, stop_flag),
                daemon=True
            )
            t.start()

            self.active_cameras[camera.id] = t

    def stop_camera(self, camera_id):
        if camera_id in self.stop_flags:
            self.stop_flags[camera_id]["stop"] = True

    def run_camera(self, camera, stop_flag):
        # cap = cv2.VideoCapture(camera.rtsp_url)
        cap = cv2.VideoCapture(0)  # Fallback to webcam for testing

        polygons = []
        last_zone_fetch = 0
        last_alert_time = 0

        while not stop_flag["stop"]:
            ret, frame = cap.read()

            if not ret:
                cap.release()
                time.sleep(2)
                # cap = cv2.VideoCapture(camera.rtsp_url)
                cap = cv2.VideoCapture(0)  # Fallback to webcam for testing
                continue

            # Load zones
            if time.time() - last_zone_fetch > 5:
                db = SessionLocal()
                zones = db.query(Zone).filter(Zone.camera_id == camera.id).all()
                db.close()

                polygons = [
                    Polygon([(p["x"], p["y"]) for p in z.points])
                    for z in zones
                ]
                last_zone_fetch = time.time()

            # Draw zones
            for poly in polygons:
                pts = [(int(x), int(y)) for x, y in poly.exterior.coords]
                for i in range(len(pts)-1):
                    cv2.line(frame, pts[i], pts[i+1], (255, 0, 0), 2)

            # Detection
            results = self.model(frame)[0]
            intrusion = False

            for box in results.boxes:
                if int(box.cls[0]) == 0:
                    x1, y1, x2, y2 = map(int, box.xyxy[0])
                    foot = (int((x1+x2)/2), int(y2))

                    for poly in polygons:
                        if poly.contains(Point(foot)):
                            intrusion = True
                            cv2.rectangle(frame,(x1,y1),(x2,y2),(0,0,255),2)
                            break

            self.intrusion_flags[camera.id] = intrusion

            # Save frame
            with self.frame_locks[camera.id]:
                self.latest_frames[camera.id] = frame.copy()

            # Alert
            if intrusion and time.time() - last_alert_time > 10:
                last_alert_time = time.time()

                filename = f"alerts/cam{camera.id}_{int(time.time())}.jpg"
                cv2.imwrite(filename, frame)

                db = SessionLocal()
                db.add(Alert(camera_id=camera.id, image_path=filename))
                db.commit()
                db.close()

                send_email(filename)

                asyncio.run(ws_manager.broadcast({
                    "type": "intrusion",
                    "camera_id": camera.id,
                    "timestamp": datetime.now().isoformat()
                }))

        cap.release()

    def generate_frames(self, camera_id):
        while True:
            if camera_id not in self.latest_frames:
                time.sleep(0.1)
                continue

            with self.frame_locks[camera_id]:
                frame = self.latest_frames[camera_id].copy()

            _, buffer = cv2.imencode(".jpg", frame)
            yield (b'--frame\r\n'
                   b'Content-Type: image/jpeg\r\n\r\n' +
                   buffer.tobytes() +
                   b'\r\n')

camera_manager = CameraManager()

# -----------------------------
# SYNC CAMERAS
# -----------------------------
def sync_cameras():
    while True:
        db = SessionLocal()
        cams = db.query(Camera).all()
        db.close()

        db_ids = set(c.id for c in cams)
        active_ids = set(camera_manager.active_cameras.keys())

        for cam in cams:
            if cam.id not in active_ids:
                camera_manager.start_camera(cam)

        for cid in active_ids:
            if cid not in db_ids:
                camera_manager.stop_camera(cid)

        time.sleep(5)

# -----------------------------
# FASTAPI APP
# -----------------------------
@asynccontextmanager
async def lifespan(app: FastAPI):
    threading.Thread(target=sync_cameras, daemon=True).start()
    yield

app = FastAPI(lifespan=lifespan)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/alerts", StaticFiles(directory="alerts"), name="alerts")

# -----------------------------
# APIs
# -----------------------------
@app.post("/add-camera")
def add_camera(cam: CameraRequest):
    db = SessionLocal()
    db_cam = Camera(name=cam.name, rtsp_url=cam.rtsp_url)
    db.add(db_cam)
    db.commit()
    db.refresh(db_cam)
    db.close()

    camera_manager.start_camera(db_cam)
    return db_cam

@app.get("/cameras")
def get_cameras():
    db = SessionLocal()
    cams = db.query(Camera).all()
    db.close()

    return [
        {
            "id": c.id,
            "name": c.name,
            "rtsp_url": c.rtsp_url,
            "intrusion": camera_manager.intrusion_flags.get(c.id, False)
        }
        for c in cams
    ]

@app.delete("/camera/{camera_id}")
def delete_camera(camera_id: int):
    db = SessionLocal()
    cam = db.query(Camera).filter(Camera.id == camera_id).first()

    if cam:
        db.delete(cam)
        db.commit()

    db.close()
    camera_manager.stop_camera(camera_id)

    return {"message": "deleted"}

@app.post("/save-zone")
def save_zone(zone: ZoneRequest):
    db = SessionLocal()
    db.add(Zone(
        camera_id=zone.camera_id,
        points=[p.dict() for p in zone.points]
    ))
    db.commit()
    db.close()

    return {"message": "zone saved"}

@app.get("/video-feed/{camera_id}")
def video_feed(camera_id: int):
    return StreamingResponse(
        camera_manager.generate_frames(camera_id),
        media_type="multipart/x-mixed-replace; boundary=frame"
    )

@app.get("/alerts")
def get_alerts():
    db = SessionLocal()
    alerts = db.query(Alert).all()
    db.close()

    return [
        {
            "camera_id": a.camera_id,
            "image_path": a.image_path,
            "timestamp": str(a.id)  # or add real timestamp column
        }
        for a in alerts
    ]

class DeleteRequest(BaseModel):
    ids: List[int]

@app.delete("/alerts/delete")
def delete_selected_alerts(req: DeleteRequest):
    db = SessionLocal()

    # Fetch matching alerts
    alerts = db.query(Alert).filter(Alert.id.in_(req.ids)).all()

    deleted_ids = []

    for alert in alerts:
        # Delete image file
        try:
            if alert.image_path and os.path.exists(alert.image_path):
                os.remove(alert.image_path)
        except Exception as e:
            print(f"File delete error for {alert.image_path}:", e)

        deleted_ids.append(alert.id)

    # Delete DB records
    db.query(Alert).filter(Alert.id.in_(deleted_ids)).delete(synchronize_session=False)

    db.commit()
    db.close()

    return {
        "message": "Selected alerts deleted",
        "deleted_ids": deleted_ids,
        "count": len(deleted_ids)
    }

@app.websocket("/ws/alerts")
async def websocket_endpoint(ws: WebSocket):
    await ws_manager.connect(ws)
    try:
        while True:
            await ws.receive_text()
    except:
        ws_manager.disconnect(ws)