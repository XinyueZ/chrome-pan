(() => {
  const TEARDOWN_EVENT = "__dia_pan_teardown__";
  try {
    document.dispatchEvent(new CustomEvent(TEARDOWN_EVENT));
    const staleOverlay = document.getElementById("__dia-pan-cursor-host");
    if (staleOverlay) staleOverlay.remove();
  } catch (_) {}

  if (window.__DIA_PAN_INITIALIZED__) return;
  window.__DIA_PAN_INITIALIZED__ = true;

  const STORAGE_KEY = "panEnabled";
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

  function stopDragging() {
    if (!isDragging) return;
    isDragging = false;
    scrollChain = [];
    const root = getRoot();
    if (root) {
      root.removeAttribute("data-pan-dragging");
    }
  }

  function applyPanState(enabled) {
    panEnabled = Boolean(enabled);
    const root = getRoot();
    if (!root) return;
    root.removeAttribute("data-pan-custom-cursor");
    if (panEnabled) {
      root.setAttribute("data-pan-active", "true");
      root.setAttribute("data-pan-cursor", "true");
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
      stopDragging();
      root.removeAttribute("data-pan-active");
      root.removeAttribute("data-pan-cursor");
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

  // Start Pan drag ("抓") on left mouse button down
  window.addEventListener(
    "mousedown",
    (event) => {
      if (!panEnabled || !isExtensionAlive()) return;
      if (event.button === 2) return;

      const target = getEventTargetElement(event);
      if (isExemptTarget(target, event)) return;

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
    },
    { capture: true, signal }
  );

  // Zero-overhead mousemove: only runs while actively dragging
  window.addEventListener(
    "mousemove",
    (event) => {
      if (!panEnabled || !isDragging) return;
      if ((event.buttons & 1) === 0) {
        stopDragging();
        return;
      }
      const dx = lastX - event.clientX;
      const dy = lastY - event.clientY;
      lastX = event.clientX;
      lastY = event.clientY;
      applyPanDelta(dx, dy);
      event.preventDefault();
      event.stopPropagation();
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

  // End Pan drag ("放") on release
  window.addEventListener(
    "pointerup",
    (event) => {
      if (!panEnabled || !isDragging) return;
      suppressNextMouseUp = true;
      stopDragging();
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
      suppressNextMouseUp = false;
      stopDragging();
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    },
    { capture: true, signal }
  );

  window.addEventListener(
    "blur",
    () => {
      suppressNextMouseUp = false;
      stopDragging();
    },
    { signal }
  );

  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) {
        suppressNextMouseUp = false;
        stopDragging();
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
      stopDragging();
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
