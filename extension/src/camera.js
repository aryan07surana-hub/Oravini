navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" }, audio: false })
  .then((s) => { document.getElementById("v").srcObject = s; })
  .catch(() => { document.body.style.background = "#2563EB"; });
