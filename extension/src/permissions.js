const q = new URLSearchParams(location.search);
navigator.mediaDevices.getUserMedia({ video: q.has("cam"), audio: q.has("mic") })
  .then((s) => { s.getTracks().forEach((t) => t.stop()); document.getElementById("msg").textContent = "All set! You can close this tab and press Start recording."; setTimeout(() => window.close(), 1200); })
  .catch(() => { document.getElementById("msg").textContent = "Permission was blocked. Enable camera/microphone for this extension in chrome://settings/content, then try again."; });
