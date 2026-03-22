import React, { useEffect, useState } from "react";
import {
  Drawer,
  Typography,
  List,
  ListItem,
  ListItemText,
  Checkbox,
  Button,
  FormControlLabel
} from "@mui/material";

export default function AlertSidebar({ open, onClose }) {
  const [alerts, setAlerts] = useState([]);
  const [selected, setSelected] = useState([]);
  const [selectAll, setSelectAll] = useState(false);

  const loadAlerts = async () => {
    try {
      const res = await fetch("http://localhost:8000/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" }
      });
      const data = await res.json();
      const reversed = data.reverse();
      setAlerts(reversed);
      setSelected([]);
      setSelectAll(false);
    } catch (err) {
      console.error("Error loading alerts:", err);
    }
  };

  useEffect(() => {
    if (open) loadAlerts();
  }, [open]);

  const toggleSelectAll = () => {
    if (selectAll) {
      setSelected([]);
    } else {
      setSelected(alerts.map((_, i) => i));
    }
    setSelectAll(!selectAll);
  };

  const toggleSelect = (index) => {
    if (selected.includes(index)) {
      setSelected(selected.filter(i => i !== index));
    } else {
      setSelected([...selected, index]);
    }
  };

  const deleteSelected = async () => {
    const ids = selected.map(i => alerts[i].id);

    await fetch("http://localhost:8000/alerts/delete", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids:ids })
    });

    loadAlerts();
  };

  return (
    <Drawer anchor="right" open={open} onClose={onClose}>
      <div style={{ width: 350, padding: 10 }}>
        <Typography variant="h6">Alert History</Typography>

        {/* Select All */}
        <FormControlLabel
          control={
            <Checkbox
              checked={selectAll}
              onChange={toggleSelectAll}
            />
          }
          label="Select All"
        />

        {/* Delete Button */}
        <Button
          variant="contained"
          color="error"
          fullWidth
          disabled={selected.length === 0}
          onClick={deleteSelected}
          style={{ marginBottom: 10 }}
        >
          Delete Selected
        </Button>

        <List>
          {alerts.map((a, i) => (
            <ListItem key={i} alignItems="flex-start">
              <Checkbox
                checked={selected.includes(i)}
                onChange={() => toggleSelect(i)}
              />

              <img
                src={`http://localhost:8000/${a.image_path}`}
                alt="alert"
                style={{
                  width: 100,
                  height: 70,
                  objectFit: "cover",
                  marginRight: 10,
                  borderRadius: 4
                }}
              />

              <ListItemText
                primary={`Camera ${a.camera_id}`}
                secondary={a.timestamp}
              />
            </ListItem>
          ))}
        </List>
      </div>
    </Drawer>
  );
}
