import { Button, Stack, Typography } from "@mui/material";
import React, { useRef, useState, useEffect } from "react";

export default function PolygonDrawer() {
  const canvasRef = useRef(null);
  const videoRef = useRef(null);

  const [points, setPoints] = useState([]);
  const [isClosed, setIsClosed] = useState(false);

  // -----------------------------
  // Start Webcam
  // -----------------------------
  useEffect(() => {
    const startCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
        });
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      } catch (err) {
        console.error("Error accessing webcam:", err);
      }
    };

    startCamera();
  }, []);

  // -----------------------------
  // Handle Click (Add Points)
  // -----------------------------
  const handleClick = (e) => {
    if (isClosed) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    setPoints([...points, { x, y }]);
  };

  const closePolygon = () => {
    if (points.length > 2) {
      setIsClosed(true);
    }
  };

  const reset = () => {
    setPoints([]);
    setIsClosed(false);
  };

  // -----------------------------
  // Draw Loop (Video + Polygon)
  // -----------------------------
  const draw = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");

    // Draw video frame
    if (videoRef.current && videoRef.current.readyState === 4) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    }

    if (points.length === 0) return;

    // Draw polygon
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

    // Draw points
    points.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, 2 * Math.PI);
      ctx.fillStyle = "blue";
      ctx.fill();
    });
  };

  // Continuous rendering loop
  useEffect(() => {
    let animationFrameId;

    const render = () => {
      draw();
      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => cancelAnimationFrame(animationFrameId);
  }, [points, isClosed]);

  return (
    <div className="p-4">
        <Typography variant="h4" gutterBottom>
          Draw Geofence on Live Camera
        </Typography>

        

      {/* Hidden video element */}
      <video ref={videoRef} style={{ display: "none" }} />

      <canvas
        ref={canvasRef}
        width={800}
        height={500}
        className="border border-gray-400"
        onClick={handleClick}
      />

      <Stack direction="row" spacing={2} className="mt-4">
        <Button variant="contained" color="primary" onClick={closePolygon} disabled={isClosed || points.length < 3}>
          Close Polygon
        </Button>
         
         <Button variant="contained" color="primary" onClick={reset}>
          Reset
        </Button>
      </Stack>

      <div className="mt-4">
        <h3 className="font-semibold">Coordinates:</h3>
        <pre className="bg-gray-100 p-2 rounded text-sm">
          {/* {JSON.stringify(points, null, 2)} */}
          {`[${points.map(p => `(${p.x},${p.y})`).join(',')}]`}
        </pre>
      </div>
    </div>
  );
}
