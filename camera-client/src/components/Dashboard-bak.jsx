import React, { useEffect, useState } from "react";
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
  CardActions
} from "@mui/material";

export default function Dashboard_Bak() {
  const [cameras, setCameras] = useState([]);
  const [open, setOpen] = useState(false);
  const [newCamera, setNewCamera] = useState({ name: "", rtsp_url: "" });

  // -----------------------------
  // Fetch Cameras
  // -----------------------------
  const loadCameras = async () => {
    const res = await fetch("http://localhost:8000/cameras");
    const data = await res.json();
    setCameras(data);
  };

  useEffect(() => {
    loadCameras();
  }, []);

  // -----------------------------
  // Add Camera
  // -----------------------------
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

  return (
    <div>
      {/* Header */}
      <AppBar position="static">
        <Toolbar>
          <Typography variant="h6">AI Surveillance Dashboard</Typography>
        </Toolbar>
      </AppBar>

      {/* Controls */}
      <div style={{ padding: 16 }}>
        <Button variant="contained" onClick={() => setOpen(true)}>
          Add Camera
        </Button>
      </div>

      {/* Camera Grid */}
      <Grid container spacing={2} style={{ padding: 16 }}>
        {cameras.map((cam) => (
          <Grid item xs={12} md={6} lg={4} key={cam.id}>
            <Card>
                
              <CardContent>
                <Typography variant="h6">{cam.name.toUpperCase()}</Typography>

                {/* Live Feed */}
                <img
                  src={`http://localhost:8000/video-feed/${cam.id}`}
                  alt="feed"
                  style={{ width: "300px", height: "200px", marginTop: 10 }}
                />

                {/* <Button
                  variant="outlined"
                  style={{ marginTop: 10 }}
                  onClick={() =>
                    window.open(`/polygon-editor?camera_id=${cam.id}`)
                  }
                >
                  Edit Zone
                </Button> */}
              </CardContent>
              <CardActions>
                    <Button size="small" color="primary" onClick={() => window.open(`/polygon-editor?camera_id=${cam.id}`)}>
                        Edit Zone
                    </Button>

                </CardActions>
            </Card>
          </Grid>
        ))}
      </Grid>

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
