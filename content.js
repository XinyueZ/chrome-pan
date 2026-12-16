(() => {
  const TEARDOWN_EVENT = "__dia_pan_teardown__";
  try {
    document.dispatchEvent(new CustomEvent(TEARDOWN_EVENT));
  } catch (_) {}

  if (window.__DIA_PAN_INITIALIZED__) return;
  window.__DIA_PAN_INITIALIZED__ = true;

  const STORAGE_KEY = "panEnabled";
  const CURSOR_HOST_ID = "__dia-pan-cursor-host";

  const INTERACTIVE_ROLES = new Set([
    "button",
    "link",
    "tab",
    "menuitem",
    "menuitemcheckbox",
    "menuitemradio",
    "switch",
    "checkbox",
    "radio",
    "textbox",
    "searchbox",
    "combobox",
    "spinbutton",
    "slider"
  ]);

  const WINDOW_DRAG_CURSORS = new Set([
    "move",
    "all-scroll",
    "col-resize",
    "row-resize",
    "n-resize",
    "s-resize",
    "e-resize",
    "w-resize",
    "ne-resize",
    "nw-resize",
    "se-resize",
    "sw-resize",
    "ew-resize",
    "ns-resize",
    "nesw-resize",
    "nwse-resize"
  ]);

  const EXPLICIT_DRAG_HANDLE_SELECTOR = [
    "[data-drag-handle]",
    "[data-draggable]",
    "[data-window-header]",
    ".drag-handle",
    ".titlebar",
    ".title-bar",
    ".window-header",
    ".window-title",
    ".modal-header",
    ".dialog-header",
    ".ui-draggable-handle",
    ".react-draggable-handle",
    ".ant-modal-header",
    ".el-dialog__header",
    ".MuiDialogTitle-root"
  ].join(",");

  const HEADER_HINT_REGEX = /(?:^|[-_\s])(header|titlebar|title-bar|title|topbar|top-bar|caption|drag)(?:$|[-_\s])/i;

  let tornDown = false;
  let panEnabled = false;
  let isDragging = false;
  let suppressNextMouseUp = false;
  let lastX = 0;
  let lastY = 0;
  let scrollChain = [];

  // Hover cache so 120Hz mousemove stays ultra-fast
  let lastHoverEl = null;
  let lastHoverExempt = false;
  let lastHoverClientY = -1;

  // Animated SVG hand cursor state
  let cursorHost = null;
  let cursorRoot = null;
  let cursorLayer = null;
  let cursorMotion = null;
  let cursorTilt = null;
  let cursorSvg = null;
  let cursorRing = null;
  let cursorVisible = false;
  let tiltResetTimer = null;
  let releaseAnimTimer = null;

  const abortController = new AbortController();
  const { signal } = abortController;

  function isExtensionAlive() {
    if (tornDown) return false;
    try {
      return Boolean(typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id);
    } catch (_) {
      return false;
    }
  }

  function getRoot() {
    return document.documentElement;
  }

  function ensureCursorOverlay() {
    const root = getRoot();
    if (!root) return false;
    if (cursorHost && cursorHost.isConnected) return true;

    // Clean up any stale host left from a prior extension reload
    const stale = document.getElementById(CURSOR_HOST_ID);
    if (stale) stale.remove();

    cursorHost = document.createElement("div");
    cursorHost.id = CURSOR_HOST_ID;
    cursorHost.style.cssText =
      "all: initial !important; position: fixed !important; inset: 0 !important; width: 0 !important; height: 0 !important; pointer-events: none !important; z-index: 2147483647 !important; overflow: visible !important;";

    cursorRoot = cursorHost.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = [
      ":host { all: initial; position: fixed; left: 0; top: 0; pointer-events: none; z-index: 2147483647; }",
      ".pan-cursor {",
      "  position: fixed;",
      "  left: 0;",
      "  top: 0;",
      "  width: 36px;",
      "  height: 36px;",
      "  margin-left: -18px;",
      "  margin-top: -18px;",
      "  pointer-events: none;",
      "  opacity: 0;",
      "  will-change: transform, opacity;",
      "  transition: opacity 90ms ease;",
      "}",
      ".pan-cursor.visible {",
      "  opacity: 1;",
      "}",
      ".pan-ring {",
      "  position: absolute;",
      "  left: 50%;",
      "  top: 52%;",
      "  width: 40px;",
      "  height: 40px;",
      "  margin-left: -20px;",
      "  margin-top: -20px;",
      "  border-radius: 50%;",
      "  border: 2px solid rgba(30, 34, 42, 0.55);",
      "  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.7);",
      "  opacity: 0;",
      "  pointer-events: none;",
      "  transform: scale(0.8);",
      "}",
      ".pan-ring.anim-grab {",
      "  animation: pan-grab-ring 210ms cubic-bezier(0.2, 0.9, 0.3, 1) forwards;",
      "}",
      ".pan-ring.anim-release {",
      "  animation: pan-release-ring 240ms cubic-bezier(0.22, 1, 0.36, 1) forwards;",
      "}",
      ".pan-hand-motion {",
      "  width: 36px;",
      "  height: 36px;",
      "  transform-origin: 50% 58%;",
      "  filter: drop-shadow(0 3px 5px rgba(0, 0, 0, 0.25));",
      "  transition: transform 170ms cubic-bezier(0.34, 1.56, 0.64, 1), filter 120ms ease;",
      "}",
      ".pan-hand-motion.grabbing {",
      "  animation: pan-grab-squish 160ms cubic-bezier(0.22, 1.4, 0.36, 1) forwards;",
      "  filter: drop-shadow(0 1px 1.5px rgba(0, 0, 0, 0.42));",
      "}",
      ".pan-hand-motion.releasing {",
      "  animation: pan-release-pop 260ms cubic-bezier(0.34, 1.56, 0.64, 1) forwards;",
      "  filter: drop-shadow(0 3px 5px rgba(0, 0, 0, 0.25));",
      "}",
      ".pan-hand-tilt {",
      "  width: 100%;",
      "  height: 100%;",
      "  transform-origin: 50% 60%;",
      "  transition: transform 95ms ease-out;",
      "}",
      "svg {",
      "  display: block;",
      "  width: 36px;",
      "  height: 36px;",
      "  overflow: visible;",
      "}",
      "/* Finger curl & uncurl spring animations */",
      ".finger {",
      "  transition: transform 210ms cubic-bezier(0.34, 1.56, 0.64, 1);",
      "}",
      "svg.grabbing .finger {",
      "  transition: transform 110ms cubic-bezier(0.2, 0.9, 0.3, 1.15);",
      "}",
      ".f-thumb { transform-origin: 15px 31px; transform: rotate(-28deg) translate(0px, 0px) scaleY(1); }",
      ".f-index { transform-origin: 16.6px 25.5px; transform: rotate(-5deg) translateY(0px) scaleY(1); }",
      ".f-middle { transform-origin: 23.2px 25.5px; transform: rotate(0deg) translateY(0px) scaleY(1); }",
      ".f-ring { transform-origin: 29.8px 25.5px; transform: rotate(4deg) translateY(0px) scaleY(1); }",
      ".f-pinky { transform-origin: 36.0px 26.5px; transform: rotate(8deg) translateY(0px) scaleY(1); }",
      "svg.grabbing .f-thumb { transform: rotate(18deg) translate(2.8px, -3.0px) scaleY(0.84); }",
      "svg.grabbing .f-index { transform: rotate(0deg) translateY(3.2px) scaleY(0.58); }",
      "svg.grabbing .f-middle { transform: rotate(0deg) translateY(3.4px) scaleY(0.54); }",
      "svg.grabbing .f-ring { transform: rotate(0deg) translateY(3.2px) scaleY(0.56); }",
      "svg.grabbing .f-pinky { transform: rotate(0deg) translateY(2.6px) scaleY(0.62); }",
      ".curl-cap {",
      "  opacity: 0;",
      "  transition: opacity 90ms ease;",
      "}",
      "svg.grabbing .curl-cap {",
      "  opacity: 1;",
      "}",
      "@keyframes pan-grab-squish {",
      "  0% { transform: scale(1) translateY(0px); }",
      "  45% { transform: scale(0.80, 0.88) translateY(3px); }",
      "  100% { transform: scale(0.86) translateY(2px); }",
      "}",
      "@keyframes pan-release-pop {",
      "  0% { transform: scale(0.86) translateY(2px); }",
      "  48% { transform: scale(1.13) translateY(-2px); }",
      "  78% { transform: scale(0.97) translateY(0px); }",
      "  100% { transform: scale(1) translateY(0px); }",
      "}",
      "@keyframes pan-grab-ring {",
      "  0% { opacity: 0; transform: scale(1.25); }",
      "  30% { opacity: 0.55; transform: scale(0.95); }",
      "  100% { opacity: 0; transform: scale(0.52); }",
      "}",
      "@keyframes pan-release-ring {",
      "  0% { opacity: 0; transform: scale(0.58); }",
      "  25% { opacity: 0.45; transform: scale(0.86); }",
      "  100% { opacity: 0; transform: scale(1.36); }",
      "}"
    ].join("\n");

    cursorLayer = document.createElement("div");
    cursorLayer.className = "pan-cursor";
    cursorLayer.innerHTML = [
      '<div class="pan-ring"></div>',
      '<div class="pan-hand-motion">',
      '  <div class="pan-hand-tilt">',
      '    <svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">',
      '      <!-- Seamless rounded palm base (open U-stroke, zero top seam) -->',
      '      <path d="M13.6 24.8 L38.8 24.8 L38.8 31.2 C38.8 38.2 33.6 42.8 26.2 42.8 C18.8 42.8 13.6 38.0 13.6 31.0 Z" fill="#FFFFFF" />',
      '      <path d="M13.6 25.4 L13.6 31.0 C13.6 38.0 18.8 42.8 26.2 42.8 C33.6 42.8 38.8 38.2 38.8 31.2 L38.8 25.4" fill="none" stroke="#1E222A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />',
      '      <!-- 4 articulated fingers (open arches flow seamlessly into palm; curl caps appear on grab) -->',
      '      <g class="finger f-index">',
      '        <path d="M13.6 26.2 L13.6 11.5 A3.0 3.0 0 0 1 19.6 11.5 L19.6 26.2" fill="#FFFFFF" stroke="#1E222A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />',
      '        <path class="curl-cap" d="M13.6 25.6 A3.0 3.0 0 0 0 19.6 25.6" fill="#FFFFFF" stroke="#1E222A" stroke-width="2.6" stroke-linecap="round" />',
      '      </g>',
      '      <g class="finger f-middle">',
      '        <path d="M20.1 26.2 L20.1 8.5 A3.1 3.1 0 0 1 26.3 8.5 L26.3 26.2" fill="#FFFFFF" stroke="#1E222A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />',
      '        <path class="curl-cap" d="M20.1 25.6 A3.1 3.1 0 0 0 26.3 25.6" fill="#FFFFFF" stroke="#1E222A" stroke-width="2.6" stroke-linecap="round" />',
      '      </g>',
      '      <g class="finger f-ring">',
      '        <path d="M26.8 26.2 L26.8 10.5 A3.0 3.0 0 0 1 32.8 10.5 L32.8 26.2" fill="#FFFFFF" stroke="#1E222A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />',
      '        <path class="curl-cap" d="M26.8 25.6 A3.0 3.0 0 0 0 32.8 25.6" fill="#FFFFFF" stroke="#1E222A" stroke-width="2.6" stroke-linecap="round" />',
      '      </g>',
      '      <g class="finger f-pinky">',
      '        <path d="M33.2 27.2 L33.2 15.2 A2.8 2.8 0 0 1 38.8 15.2 L38.8 27.2" fill="#FFFFFF" stroke="#1E222A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />',
      '        <path class="curl-cap" d="M33.2 26.6 A2.8 2.8 0 0 0 38.8 26.6" fill="#FFFFFF" stroke="#1E222A" stroke-width="2.6" stroke-linecap="round" />',
      '      </g>',
      '      <!-- Articulated thumb (clamps inward over left edge when grabbing) -->',
      '      <g class="finger f-thumb">',
      '        <path d="M9.0 33.8 L9.0 21.8 A3.1 3.1 0 0 1 15.2 21.8 L15.2 33.8" fill="#FFFFFF" stroke="#1E222A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />',
      '        <path class="curl-cap" d="M9.0 33.2 A3.1 3.1 0 0 0 15.2 33.2" fill="#FFFFFF" stroke="#1E222A" stroke-width="2.6" stroke-linecap="round" />',
      '      </g>',
      '    </svg>',
      '  </div>',
      '</div>'
    ].join("");

    cursorRoot.appendChild(style);
    cursorRoot.appendChild(cursorLayer);
    root.appendChild(cursorHost);

    cursorRing = cursorLayer.querySelector(".pan-ring");
    cursorMotion = cursorLayer.querySelector(".pan-hand-motion");
    cursorTilt = cursorLayer.querySelector(".pan-hand-tilt");
    cursorSvg = cursorLayer.querySelector("svg");
    return true;
  }

  function removeCursorOverlay() {
    hideCustomCursor();
    if (cursorHost) {
      cursorHost.remove();
      cursorHost = null;
      cursorRoot = null;
      cursorLayer = null;
      cursorMotion = null;
      cursorTilt = null;
      cursorSvg = null;
      cursorRing = null;
    }
  }

  function triggerRingAnimation(kind) {
    if (!cursorRing) return;
    cursorRing.classList.remove("anim-grab", "anim-release");
    // Force reflow so rapid grab/release retriggers cleanly
    void cursorRing.offsetWidth;
    cursorRing.classList.add(kind === "grab" ? "anim-grab" : "anim-release");
  }

  function showCustomCursor(x, y) {
    if (!panEnabled) return;
    if (!ensureCursorOverlay()) return;
    cursorLayer.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    if (!cursorVisible) {
      cursorVisible = true;
      cursorLayer.classList.add("visible");
      const root = getRoot();
      if (root) root.setAttribute("data-pan-custom-cursor", "true");
    }
  }

  function hideCustomCursor() {
    if (cursorVisible && cursorLayer) {
      cursorLayer.classList.remove("visible");
    }
    cursorVisible = false;
    const root = getRoot();
    if (root) root.removeAttribute("data-pan-custom-cursor");
  }

  function setCursorTilt(deg) {
    if (!cursorTilt) return;
    cursorTilt.style.transform = `rotate(${deg.toFixed(1)}deg)`;
  }

  function animateGrab(x, y) {
    showCustomCursor(x, y);
    if (releaseAnimTimer) {
      clearTimeout(releaseAnimTimer);
      releaseAnimTimer = null;
    }
    if (cursorMotion) {
      cursorMotion.classList.remove("releasing", "grabbing");
      void cursorMotion.offsetWidth;
      cursorMotion.classList.add("grabbing");
    }
    if (cursorSvg) {
      cursorSvg.classList.add("grabbing");
    }
    triggerRingAnimation("grab");
  }

  function animateRelease() {
    if (tiltResetTimer) {
      clearTimeout(tiltResetTimer);
      tiltResetTimer = null;
    }
    setCursorTilt(0);
    if (cursorSvg) {
      cursorSvg.classList.remove("grabbing");
    }
    if (cursorMotion) {
      cursorMotion.classList.remove("grabbing", "releasing");
      void cursorMotion.offsetWidth;
      cursorMotion.classList.add("releasing");
      if (releaseAnimTimer) clearTimeout(releaseAnimTimer);
      releaseAnimTimer = setTimeout(() => {
        if (cursorMotion) cursorMotion.classList.remove("releasing");
        releaseAnimTimer = null;
      }, 280);
    }
    triggerRingAnimation("release");
  }

  function stopDragging(playReleaseAnim = false) {
    if (!isDragging) return;
    isDragging = false;
    scrollChain = [];
    const root = getRoot();
    if (root) {
      root.removeAttribute("data-pan-dragging");
    }
    if (playReleaseAnim && panEnabled) {
      animateRelease();
    } else {
      setCursorTilt(0);
      if (cursorSvg) cursorSvg.classList.remove("grabbing");
      if (cursorMotion) cursorMotion.classList.remove("grabbing", "releasing");
    }
  }

  function applyPanState(enabled) {
    panEnabled = Boolean(enabled);
    lastHoverEl = null;
    const root = getRoot();
    if (!root) return;
    if (panEnabled) {
      root.setAttribute("data-pan-active", "true");
      root.setAttribute("data-pan-cursor", "true");
      ensureCursorOverlay();
      try {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const anchorNode = sel.anchorNode;
          const anchorEl = anchorNode && (anchorNode.nodeType === 1 ? anchorNode : anchorNode.parentElement);
          if (!isEditableTextTarget(anchorEl)) {
            sel.removeAllRanges();
          }
        }
      } catch (_) {}
    } else {
      stopDragging(false);
      removeCursorOverlay();
      root.removeAttribute("data-pan-active");
      root.removeAttribute("data-pan-cursor");
      root.removeAttribute("data-pan-custom-cursor");
    }
  }

  function getParentElement(el) {
    if (!el) return null;
    if (el.parentElement) return el.parentElement;
    const rootNode = el.getRootNode && el.getRootNode();
    if (rootNode && rootNode.host) return rootNode.host;
    return null;
  }

  function getEventTargetElement(event) {
    if (typeof event.composedPath === "function") {
      const path = event.composedPath();
      for (const node of path) {
        if (node instanceof Element) return node;
      }
    }
    const t = event.target;
    if (t instanceof Element) return t;
    if (t && t.parentElement instanceof Element) return t.parentElement;
    return null;
  }

  function isEditableTextTarget(el) {
    let cur = el;
    while (cur && cur instanceof Element) {
      const tag = cur.tagName;
      if (tag === "TEXTAREA") return true;
      if (tag === "INPUT") {
        const type = (cur.getAttribute("type") || "text").toLowerCase();
        if (!["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "image"].includes(type)) {
          return true;
        }
      }
      if (cur.isContentEditable) return true;
      const role = cur.getAttribute("role");
      if (role === "textbox" || role === "searchbox" || role === "combobox" || role === "spinbutton") {
        return true;
      }
      cur = getParentElement(cur);
    }
    return false;
  }

  function isInteractiveControl(el) {
    let cur = el;
    while (cur && cur instanceof Element) {
      const tag = cur.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        tag === "OPTION" ||
        tag === "BUTTON" ||
        tag === "SUMMARY"
      ) {
        return true;
      }
      if ((tag === "A" || tag === "AREA") && cur.hasAttribute("href")) {
        return true;
      }
      if (tag === "LABEL" && cur.control) {
        return true;
      }
      if (cur.isContentEditable) {
        return true;
      }
      const role = cur.getAttribute("role");
      if (role && INTERACTIVE_ROLES.has(role.toLowerCase())) {
        return true;
      }
      cur = getParentElement(cur);
    }
    return false;
  }

  function hasNativeWindowDragCursor(el) {
    const root = getRoot();
    const hadCursorAttr = root && root.hasAttribute("data-pan-cursor");
    if (hadCursorAttr) {
      root.removeAttribute("data-pan-cursor");
    }
    let matched = false;
    try {
      let cur = el;
      let depth = 0;
      while (cur && cur instanceof Element && depth < 6) {
        const cursor = window.getComputedStyle(cur).cursor;
        if (WINDOW_DRAG_CURSORS.has(cursor)) {
          matched = true;
          break;
        }
        cur = getParentElement(cur);
        depth++;
      }
    } finally {
      if (hadCursorAttr && panEnabled) {
        root.setAttribute("data-pan-cursor", "true");
      }
    }
    return matched;
  }

  function isWindowDragHandle(el, event) {
    if (!el) return false;

    let cur = el;
    while (cur && cur instanceof Element && cur !== document.body && cur !== document.documentElement) {
      if (cur.matches && cur.matches(EXPLICIT_DRAG_HANDLE_SELECTOR)) {
        return true;
      }
      if (
        cur.getAttribute("draggable") === "true" &&
        cur.tagName !== "IMG" &&
        cur.tagName !== "A"
      ) {
        return true;
      }
      cur = getParentElement(cur);
    }

    if (hasNativeWindowDragCursor(el)) {
      return true;
    }

    if (!event || typeof event.clientY !== "number") return false;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    cur = el;
    while (cur && cur instanceof Element && cur !== document.body && cur !== document.documentElement) {
      const tag = cur.tagName;
      if (tag !== "NAV") {
        const style = window.getComputedStyle(cur);
        const isFloating = style.position === "fixed" || style.position === "absolute";
        const isDialog =
          tag === "DIALOG" ||
          cur.getAttribute("role") === "dialog" ||
          cur.getAttribute("aria-modal") === "true";
        if (isFloating || isDialog) {
          const rect = cur.getBoundingClientRect();
          const isReasonableSubWindow =
            rect.width >= 150 &&
            rect.height >= 100 &&
            (isDialog || (rect.width < vw * 0.94 && rect.height < vh * 0.96));
          if (isReasonableSubWindow) {
            const offsetFromTop = event.clientY - rect.top;
            if (offsetFromTop >= 0 && offsetFromTop <= 44) {
              return true;
            }
            let probe = el;
            while (probe && probe !== cur && probe instanceof Element) {
              const cls = typeof probe.className === "string" ? probe.className : "";
              const isHeaderLike = probe.tagName === "HEADER" || HEADER_HINT_REGEX.test(cls);
              if (isHeaderLike) {
                const hRect = probe.getBoundingClientRect();
                if (hRect.top - rect.top <= 16 && hRect.height <= 72) {
                  return true;
                }
              }
              probe = getParentElement(probe);
            }
          }
        }
      }
      cur = getParentElement(cur);
    }
    return false;
  }

  function isExemptTarget(el, event) {
    if (!el) return false;
    return isInteractiveControl(el) || isWindowDragHandle(el, event);
  }

  function isOverflowScrollable(value) {
    return value === "auto" || value === "scroll" || value === "overlay";
  }

  function buildScrollChain(startEl) {
    const chain = [];
    const seen = new Set();
    const rootScroller = document.scrollingElement || document.documentElement;
    let cur = startEl;

    while (cur && cur instanceof Element) {
      if (cur === document.body || cur === document.documentElement) {
        break;
      }
      if (!seen.has(cur)) {
        const style = window.getComputedStyle(cur);
        const canY = isOverflowScrollable(style.overflowY) && cur.scrollHeight > cur.clientHeight + 1;
        const canX = isOverflowScrollable(style.overflowX) && cur.scrollWidth > cur.clientWidth + 1;
        if (canY || canX) {
          chain.push({ el: cur, canX, canY });
          seen.add(cur);
        }
      }
      cur = getParentElement(cur);
    }

    if (rootScroller && !seen.has(rootScroller)) {
      chain.push({ el: rootScroller, canX: true, canY: true, isRoot: true });
    }
    return chain;
  }

  function applyPanDelta(dx, dy) {
    let remX = dx;
    let remY = dy;

    for (const item of scrollChain) {
      const el = item.el;
      if (!el) continue;

      if (item.canY && Math.abs(remY) >= 0.5) {
        const beforeY = item.isRoot ? window.scrollY : el.scrollTop;
        if (item.isRoot) {
          window.scrollBy({ left: 0, top: remY, behavior: "instant" });
        } else {
          el.scrollTop = beforeY + remY;
        }
        const afterY = item.isRoot ? window.scrollY : el.scrollTop;
        remY -= afterY - beforeY;
      }

      if (item.canX && Math.abs(remX) >= 0.5) {
        const beforeX = item.isRoot ? window.scrollX : el.scrollLeft;
        if (item.isRoot) {
          window.scrollBy({ left: remX, top: 0, behavior: "instant" });
        } else {
          el.scrollLeft = beforeX + remX;
        }
        const afterX = item.isRoot ? window.scrollX : el.scrollLeft;
        remX -= afterX - beforeX;
      }

      if (Math.abs(remX) < 0.5 && Math.abs(remY) < 0.5) {
        break;
      }
    }
  }

  // Disable mouse wheel & trackpad scrolling while Pan mode is active
  window.addEventListener(
    "wheel",
    (event) => {
      if (!panEnabled || !isExtensionAlive()) return;
      event.preventDefault();
      event.stopPropagation();
    },
    { capture: true, passive: false, signal }
  );

  // Prevent text selection outside editable inputs
  document.addEventListener(
    "selectstart",
    (event) => {
      if (!panEnabled || !isExtensionAlive()) return;
      const target = getEventTargetElement(event);
      if (isEditableTextTarget(target)) return;
      event.preventDefault();
      event.stopPropagation();
    },
    { capture: true, signal }
  );

  // Prevent image/link/element native dragging except floating window handles
  document.addEventListener(
    "dragstart",
    (event) => {
      if (!panEnabled || !isExtensionAlive()) return;
      const target = getEventTargetElement(event);
      if (isWindowDragHandle(target, event)) return;
      event.preventDefault();
      event.stopPropagation();
    },
    { capture: true, signal }
  );

  // Hide custom hand cursor when native right-click context menu opens
  window.addEventListener(
    "contextmenu",
    () => {
      if (!panEnabled) return;
      hideCustomCursor();
    },
    { capture: true, signal }
  );

  // Intercept pointerdown on non-exempt targets without preventDefault()
  // so compatibility mousedown still fires to start Pan dragging.
  window.addEventListener(
    "pointerdown",
    (event) => {
      if (!panEnabled || !isExtensionAlive()) return;
      if (event.button === 2) return;
      const target = getEventTargetElement(event);
      if (isExemptTarget(target, event)) return;
      event.stopPropagation();
      event.stopImmediatePropagation();
    },
    { capture: true, signal }
  );

  // Start Pan drag + Grab ("抓") animation on left mouse button down
  window.addEventListener(
    "mousedown",
    (event) => {
      if (!panEnabled || !isExtensionAlive()) return;
      if (event.button === 2) {
        hideCustomCursor();
        return;
      }

      const target = getEventTargetElement(event);
      if (isExemptTarget(target, event)) {
        hideCustomCursor();
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      if (event.button !== 0) return;

      if (document.activeElement && document.activeElement !== document.body && typeof document.activeElement.blur === "function") {
        document.activeElement.blur();
      }

      isDragging = true;
      lastX = event.clientX;
      lastY = event.clientY;
      scrollChain = buildScrollChain(target);
      const root = getRoot();
      if (root) {
        root.setAttribute("data-pan-dragging", "true");
      }
      animateGrab(event.clientX, event.clientY);
    },
    { capture: true, signal }
  );

  // Track animated hand cursor & pan while dragging
  window.addEventListener(
    "mousemove",
    (event) => {
      if (!panEnabled || !isExtensionAlive()) return;

      if (isDragging) {
        if ((event.buttons & 1) === 0) {
          stopDragging(true);
          return;
        }
        const dx = lastX - event.clientX;
        const dy = lastY - event.clientY;
        lastX = event.clientX;
        lastY = event.clientY;
        showCustomCursor(event.clientX, event.clientY);
        // Subtle physical tilt responding to drag direction
        const tilt = Math.max(-10, Math.min(10, -dx * 0.45 + dy * 0.08));
        setCursorTilt(tilt);
        if (tiltResetTimer) clearTimeout(tiltResetTimer);
        tiltResetTimer = setTimeout(() => setCursorTilt(0), 90);
        applyPanDelta(dx, dy);
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      const target = getEventTargetElement(event);
      if (target !== lastHoverEl || Math.abs(event.clientY - lastHoverClientY) > 12) {
        lastHoverEl = target;
        lastHoverClientY = event.clientY;
        lastHoverExempt = isExemptTarget(target, event);
      }
      if (lastHoverExempt) {
        hideCustomCursor();
      } else {
        showCustomCursor(event.clientX, event.clientY);
      }
    },
    { capture: true, signal }
  );

  window.addEventListener(
    "pointermove",
    (event) => {
      if (!panEnabled || !isDragging) return;
      event.stopPropagation();
    },
    { capture: true, signal }
  );

  // End Pan drag + Release ("放") animation
  window.addEventListener(
    "pointerup",
    (event) => {
      if (!panEnabled || !isDragging) return;
      suppressNextMouseUp = true;
      stopDragging(true);
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    },
    { capture: true, signal }
  );

  window.addEventListener(
    "mouseup",
    (event) => {
      if (!panEnabled) return;
      if (!isDragging && !suppressNextMouseUp) return;
      const wasDragging = isDragging;
      suppressNextMouseUp = false;
      if (wasDragging) stopDragging(true);
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    },
    { capture: true, signal }
  );

  document.addEventListener(
    "mouseleave",
    () => {
      if (!panEnabled) return;
      if (!isDragging) hideCustomCursor();
    },
    { signal }
  );

  window.addEventListener(
    "blur",
    () => {
      suppressNextMouseUp = false;
      stopDragging(false);
      hideCustomCursor();
    },
    { signal }
  );

  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) {
        suppressNextMouseUp = false;
        stopDragging(false);
        hideCustomCursor();
      }
    },
    { signal }
  );

  // Block stray click / dblclick / auxclick outside exempt interactive elements
  function blockNonExemptClick(event) {
    if (!panEnabled || !isExtensionAlive()) return;
    if (event.button === 2) return;
    const target = getEventTargetElement(event);
    if (isExemptTarget(target, event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
  }

  window.addEventListener("click", blockNonExemptClick, { capture: true, signal });
  window.addEventListener("dblclick", blockNonExemptClick, { capture: true, signal });
  window.addEventListener("auxclick", blockNonExemptClick, { capture: true, signal });

  // Clean teardown if extension is reloaded on an already-open tab
  document.addEventListener(
    TEARDOWN_EVENT,
    () => {
      tornDown = true;
      stopDragging(false);
      removeCursorOverlay();
      abortController.abort();
      window.__DIA_PAN_INITIALIZED__ = false;
    },
    { once: true, signal }
  );

  // Sync global Pan state via chrome.storage & runtime messages
  chrome.storage.local.get({ [STORAGE_KEY]: false }, (result) => {
    if (isExtensionAlive()) {
      applyPanState(Boolean(result[STORAGE_KEY]));
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (!isExtensionAlive()) return;
    if (area === "local" && Object.prototype.hasOwnProperty.call(changes, STORAGE_KEY)) {
      applyPanState(Boolean(changes[STORAGE_KEY].newValue));
    }
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (!isExtensionAlive()) return;
    if (message && message.type === "PAN_SET_STATE") {
      applyPanState(Boolean(message.enabled));
    }
  });
})();
