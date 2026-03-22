import React, { useEffect, useState, useRef } from "react";
import {
  AppBar,
  Toolbar,
  Typography,
  Grid,
  Card,
  CardContent,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  TextField,
  Snackbar,
  CardActions
} from "@mui/material";
import AlertSidebar from "./Alertsidebar";
import Topbar from "./Topbar";

export default function Dashboard() {
  const [cameras, setCameras] = useState([]);
  const [open, setOpen] = useState(false);
  const [zoneOpen, setZoneOpen] = useState(false);
  const [selectedCamera, setSelectedCamera] = useState(null);
  const [alertMsg, setAlertMsg] = useState("");

  const [newCamera, setNewCamera] = useState({ name: "", rtsp_url: "" });

  const canvasRef = useRef(null);
  const videoImgRef = useRef(null);
  const [points, setPoints] = useState([]);
  const [isClosed, setIsClosed] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);

  const loadCameras = async () => {
    const res = await fetch("http://localhost:8000/cameras", {
      method: "POST",
      headers: { "Content-Type": "application/json" }
    });
    const data = await res.json();
    setCameras(data);
  };

  useEffect(() => {
    loadCameras();
  }, []);

  // 🔥 WebSocket alerts
  useEffect(() => {
    const ws = new WebSocket("ws://localhost:8000/ws/alerts");

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);

      if (data.type === "intrusion") {
        setAlertMsg(`🚨 Intrusion on Camera ${data.camera_id}`);

        setCameras(prev =>
          prev.map(cam =>
            cam.id === data.camera_id
              ? { ...cam, intrusion: true }
              : cam
          )
        );

        setTimeout(() => {
          setCameras(prev =>
            prev.map(cam =>
              cam.id === data.camera_id
                ? { ...cam, intrusion: false }
                : cam
            )
          );
        }, 5000);
      }
    };

    return () => ws.close();
  }, []);

  const addCamera = async () => {
    await fetch("http://localhost:8000/add-camera", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newCamera),
    });

    setOpen(false);
    setNewCamera({ name: "", rtsp_url: "" });
    loadCameras();
  };

  const openZoneEditor = (cam) => {
    setSelectedCamera(cam);
    setPoints([]);
    setIsClosed(false);
    setZoneOpen(true);
  };

  const handleCanvasClick = (e) => {
    if (isClosed) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    setPoints([...points, { x, y }]);
  };

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");

    if (videoImgRef.current) {
      ctx.drawImage(videoImgRef.current, 0, 0, canvas.width, canvas.height);
    }

    if (points.length === 0) return;

    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    points.forEach((p) => ctx.lineTo(p.x, p.y));

    if (isClosed) {
      ctx.closePath();
      ctx.fillStyle = "rgba(255,0,0,0.2)";
      ctx.fill();
    }

    ctx.strokeStyle = "red";
    ctx.lineWidth = 2;
    ctx.stroke();
  };

  useEffect(() => {
    let id;
    const loop = () => {
      draw();
      id = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(id);
  }, [points, isClosed, selectedCamera]);

  const saveZone = async () => {
    await fetch("http://localhost:8000/save-zone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        camera_id: selectedCamera.id,
        points
      })
    });

    setZoneOpen(false);
  };

  return (
    <div>
      {/* <AppBar position="static">
        <Toolbar>
          <Typography variant="h6">My Geo-Fencing App</Typography>
        </Toolbar>
      </AppBar> */}
      <Topbar />

      <div style={{ padding: 16 }}>
        <Button variant="contained" onClick={() => setOpen(true)}>
          Add Camera
        </Button>
      </div>

      <Grid container spacing={2} style={{ padding: 16 }}>
        {cameras.map((cam) => (
          <Grid item xs={12} md={6} lg={4} key={cam.id}>
            <Card>
              <CardContent>
                <Typography variant="h6">{cam.name}</Typography>

                <div style={{ position: "relative" }}>
                  <img
                    src={`http://localhost:8000/video-feed/${cam.id}`}
                    alt="feed"
                    style={{ width: "100%" }}
                  />

                  {cam.intrusion && (
                    <div style={{
                      position: "absolute",
                      top: 10,
                      right: 10,
                      background: "red",
                      color: "white",
                      padding: "4px 8px"
                    }}>
                      ALERT
                    </div>
                  )}
                </div>

                
              </CardContent>
              <CardActions>
                <Button
                  onClick={() => openZoneEditor(cam)}
                  style={{ marginTop: 10 }}
                >
                  Add Zone
                </Button>
                    <Button
                        color="inherit"
                        onClick={() => setDrawerOpen(true)}
                        style={{ marginLeft: "auto" }}
                        >
                        Alerts
                    </Button>
              </CardActions>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Dialog open={zoneOpen} onClose={() => setZoneOpen(false)}>
        <DialogTitle>Draw Zone</DialogTitle>
        <DialogContent>
          <img
            ref={videoImgRef}
            src={selectedCamera ? `http://localhost:8000/video-feed/${selectedCamera.id}` : ""}
            style={{ display: "none" }}
          />

          <canvas
            ref={canvasRef}
            width={600}
            height={400}
            onClick={handleCanvasClick}
            style={{ border: "1px solid #ccc" }}
          />

          <Button onClick={() => setIsClosed(true)}>Close</Button>
          <Button onClick={() => setPoints([])}>Reset</Button>
          <Button onClick={saveZone}>Save</Button>
        </DialogContent>
      </Dialog>

      <Snackbar
        open={!!alertMsg}
        autoHideDuration={3000}
        message={alertMsg}
        onClose={() => setAlertMsg("")}
      />

      <AlertSidebar
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
    />

    {/* Add Camera Dialog */}
          <Dialog open={open} onClose={() => setOpen(false)}>
            <DialogTitle>Add Camera</DialogTitle>
            <DialogContent>
              <TextField
                label="Camera Name"
                fullWidth
                margin="normal"
                value={newCamera.name}
                onChange={(e) =>
                  setNewCamera({ ...newCamera, name: e.target.value })
                }
              />
    
              <TextField
                label="RTSP URL"
                fullWidth
                margin="normal"
                value={newCamera.rtsp_url}
                onChange={(e) =>
                  setNewCamera({ ...newCamera, rtsp_url: e.target.value })
                }
              />
    
              <Button variant="contained" onClick={addCamera}>
                Save
              </Button>
            </DialogContent>
          </Dialog>
    </div>
  );
}
