(function (global) {
  "use strict";

  function createInputManager() {
    const keys = {
      forward: false,
      backward: false,
      left: false,
      right: false
    };

    const joystick = {
      active: false,
      dx: 0,
      dy: 0,
      magnitude: 0,
      angle: 0
    };

    const zone = document.getElementById("joystick-zone");
    const base = document.getElementById("joystick-base");
    const knob = document.getElementById("joystick-knob");
    const pauseBtn = document.getElementById("btn-pause");
    const controlsHint = document.getElementById("controls-hint");

    let isTouchDevice = (
      "ontouchstart" in window ||
      (navigator.maxTouchPoints && navigator.maxTouchPoints > 0) ||
      (window.matchMedia && window.matchMedia("(pointer: coarse)").matches)
    );

    function updateDeviceUI(raceActive) {
      if (isTouchDevice) {
        if (raceActive) {
          zone.classList.remove("hidden");
          pauseBtn.classList.remove("hidden");
        } else {
          zone.classList.add("hidden");
          pauseBtn.classList.add("hidden");
        }
        if (controlsHint) {
          controlsHint.innerHTML = '<span class="hint-text">Use the Virtual Joystick to Steer &amp; Drive</span>';
        }
      } else {
        zone.classList.add("hidden");
        pauseBtn.classList.add("hidden");
      }
    }

    function setKey(e, pressed) {
      const code = e.code;
      const key = (e.key || "").toLowerCase();
      if (code === "KeyW" || key === "w" || code === "ArrowUp") {
        keys.forward = pressed;
      } else if (code === "KeyS" || key === "s" || code === "ArrowDown") {
        keys.backward = pressed;
      } else if (code === "KeyA" || key === "a" || code === "ArrowLeft") {
        keys.left = pressed;
      } else if (code === "KeyD" || key === "d" || code === "ArrowRight") {
        keys.right = pressed;
      }
    }

    window.addEventListener("keydown", function (e) {
      setKey(e, true);
    });

    window.addEventListener("keyup", function (e) {
      setKey(e, false);
    });

    window.addEventListener("blur", function () {
      keys.forward = false;
      keys.backward = false;
      keys.left = false;
      keys.right = false;
      resetJoystick();
    });

    // Touch / Pointer Virtual Joystick
    let activeTouchId = null;
    const maxRadius = 36;

    function updateJoystickFromPoint(clientX, clientY) {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, maxRadius);
      const angle = Math.atan2(dy, dx);

      const kx = Math.cos(angle) * clamped;
      const ky = Math.sin(angle) * clamped;
      knob.style.transform = "translate(" + kx.toFixed(1) + "px, " + ky.toFixed(1) + "px)";

      const mag = clamped / maxRadius;
      joystick.active = true;
      joystick.magnitude = mag;
      joystick.dx = mag > 0.08 ? Math.cos(angle) * mag : 0;
      joystick.dy = mag > 0.08 ? Math.sin(angle) * mag : 0;
      joystick.angle = angle;
    }

    function resetJoystick() {
      activeTouchId = null;
      joystick.active = false;
      joystick.dx = 0;
      joystick.dy = 0;
      joystick.magnitude = 0;
      knob.style.transform = "translate(0px, 0px)";
    }

    if (zone) {
      zone.addEventListener("touchstart", function (e) {
        if (!isTouchDevice) {
          isTouchDevice = true;
          updateDeviceUI(true);
        }
        if (activeTouchId === null && e.changedTouches.length > 0) {
          const t = e.changedTouches[0];
          activeTouchId = t.identifier;
          updateJoystickFromPoint(t.clientX, t.clientY);
        }
        e.preventDefault();
      }, { passive: false });

      zone.addEventListener("touchmove", function (e) {
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === activeTouchId) {
            updateJoystickFromPoint(t.clientX, t.clientY);
            break;
          }
        }
        e.preventDefault();
      }, { passive: false });

      zone.addEventListener("touchend", function (e) {
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === activeTouchId) {
            resetJoystick();
            break;
          }
        }
        e.preventDefault();
      }, { passive: false });

      zone.addEventListener("touchcancel", function () {
        resetJoystick();
      });
    }

    // Also reveal touch UI if user touches screen anywhere on hybrid devices
    window.addEventListener("touchstart", function onFirstTouch() {
      if (!isTouchDevice) {
        isTouchDevice = true;
        updateDeviceUI(false);
      }
      window.removeEventListener("touchstart", onFirstTouch);
    }, { passive: true });

    function getPlayerControl(carAngle) {
      // If joystick is active, use smooth directional steering toward stick angle
      if (joystick.active && joystick.magnitude > 0.14) {
        let diff = joystick.angle - carAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;

        // Smooth proportional steer in [-1, 1]
        const steer = Math.max(-1, Math.min(1, diff / 0.65));
        const throttle = Math.max(0.45, Math.min(1, joystick.magnitude * 1.15));
        return {
          steer,
          throttle,
          brake: false
        };
      }

      // Keyboard controls: W=Forward, A=Left, S=Brake/Reverse, D=Right
      // Note: cars auto-accelerate when race starts; W ensures full throttle, S brakes/reverses.
      let steer = 0;
      if (keys.left) steer -= 1;
      if (keys.right) steer += 1;

      return {
        steer,
        throttle: keys.backward ? 0 : 1,
        brake: keys.backward
      };
    }

    return {
      keys,
      joystick,
      isTouchDevice: function () { return isTouchDevice; },
      updateDeviceUI,
      resetJoystick,
      getPlayerControl
    };
  }

  global.MiniRace = global.MiniRace || {};
  global.MiniRace.createInputManager = createInputManager;
})(window);
