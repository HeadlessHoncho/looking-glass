/* Importance glass. The picture comes out of dark fog inside the mirror.
   The first seven percent are the most important pixels. After that, the
   quietest pixels return first and the band just outside the top seven is last. */
var GLASS_FADE_LAST = 4;
var GLASS_FADE_COUNT = GLASS_FADE_LAST + 1;
var GLASS_DRAW_MS = 40000 / (99 * GLASS_FADE_COUNT);
var GLASS_SPEED = 0.45;
var GLASS_SCALE = 4;
var GLASS_W = 1120;
var GLASS_H = 641;

var glassCanvas = null;
var glassCtx = null;
var glassPixels = null;
var glassW = 0;
var glassH = 0;
var glassRank = null;
var glassBands = null;
var glassImage = null;
var glassFog = null;
var glassFogW = 0;
var glassFogH = 0;
var glassX = 0;
var glassY = 0;
var glassTime = 0;
var glassClock = 0;
var glassRevealMs = 0;
var glassPercent = 1;
var glassFade = GLASS_FADE_LAST;
var glassCover = 1;
var glassCoverX = 0;
var glassCoverY = 0;
var glassAutoscale = false;
var glassBaseRank = null;
var glassLastSeed = 1;
var glassOptions = { speed: "normal", density: "classic", order: "classic", style: "fog" };
var GLASS_SPEED_MS = { slow: 60000, normal: 40000, fast: 20000, blitz: 10000 };
var glassPerm = new Uint8Array(512);
var GLASS_GRAD = [
  1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0,
  1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1,
  0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1
];


/* ---------------- WEBGL1 GPU FOG RENDERER (AUTOMATIC 2D FALLBACK) ---------------- */
var glassGlCanvas = null;
var glassGl = null;
var glassGlLost = false;
var glassGlForced2D = false;
var glassGlFailed = false;
var glassGlFogProg = null;
var glassGlCompProg = null;
var glassGlQuad = null;
var glassGlFbo = null;
var glassGlFogTex = null;
var glassGlPermTex = null;
var glassGlPicTex = null;
var glassGlRankTex = null;
var glassGlFogLocs = null;
var glassGlCompLocs = null;
var glassGlPermDirty = true;
var glassGlPicDirty = true;
var glassGlRankDirty = true;
var glassGlObserver = null;
var glassGlWipeTex = null;
var glassGlWipeDirty = true;
var glassGlWipeTexReady = false;

/* Wipe the Glass: per-picture-pixel mask (0 fogged, 255 wiped clear). */
var glassWipeMask = null;
var glassWipeCount = 0;
var glassWipeAny = false;
var glassWipeNudge = 0;

function glassIsForced2D() {
  try {
    if (typeof location !== "undefined" && location.search) {
      const params = new URLSearchParams(location.search);
      const v = (params.get("fog") || "").toLowerCase();
      if (v === "2d" || v === "cpu") return true;
    }
  } catch {}
  return false;
}

function glassRendererInfo() {
  const activeGl = !!(glassGl && !glassGlLost && !glassGlForced2D && !glassGlFailed && glassGlCanvas && glassGlCanvas.style.display !== "none");
  let renderer = "canvas2d";
  if (glassGl && !glassGlLost) {
    try {
      const dbg = glassGl.getExtension("WEBGL_debug_renderer_info");
      renderer = dbg ? glassGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : glassGl.getParameter(glassGl.RENDERER);
    } catch {}
  }
  return {
    backend: activeGl ? "webgl" : "2d",
    webglAvailable: !!(glassGl && !glassGlLost && !glassGlFailed),
    forced2d: glassGlForced2D,
    lost: glassGlLost,
    renderer: renderer,
  };
}

var GLASS_QUAD_VS =
  "attribute vec2 aPos;" +
  "void main(){gl_Position=vec4(aPos,0.0,1.0);}";

var GLASS_FOG_FS =
  "precision highp float;" +
  "uniform sampler2D uPerm;" +
  "uniform float uGlassX,uGlassY,uTime,uDensityBase,uDensityRange;" +
  "float perm(float i){return floor(texture2D(uPerm,vec2((mod(i,256.0)+0.5)/256.0,0.5)).r*255.0+0.5);}" +
  "float fade(float t){return t*t*t*(t*(t*6.0-15.0)+10.0);}" +
  "float gradDot(float h,float x,float y,float z){" +
    "float idx=mod(h,12.0);" +
    "float a=idx<8.0?x:y;" +
    "float b=idx<4.0?y:z;" +
    "float sa=mod(idx,2.0)<0.5?1.0:-1.0;" +
    "float sb=mod(floor(idx*0.5),2.0)<0.5?1.0:-1.0;" +
    "return sa*a+sb*b;" +
  "}" +
  "float noise(float x,float y,float z){" +
    "float x0=floor(x),y0=floor(y),z0=floor(z);" +
    "float xf=x-x0,yf=y-y0,zf=z-z0;" +
    "float u=fade(xf),v=fade(yf),w=fade(zf);" +
    "float xi=mod(x0,256.0),yi=mod(y0,256.0),zi=mod(z0,256.0);" +
    "float p0=perm(zi),p1=perm(zi+1.0);" +
    "float y00=perm(yi+p0),y10=perm(yi+1.0+p0),y01=perm(yi+p1),y11=perm(yi+1.0+p1);" +
    "float n000=gradDot(perm(xi+y00),xf,yf,zf);" +
    "float n100=gradDot(perm(xi+1.0+y00),xf-1.0,yf,zf);" +
    "float n010=gradDot(perm(xi+y10),xf,yf-1.0,zf);" +
    "float n110=gradDot(perm(xi+1.0+y10),xf-1.0,yf-1.0,zf);" +
    "float n001=gradDot(perm(xi+y01),xf,yf,zf-1.0);" +
    "float n101=gradDot(perm(xi+1.0+y01),xf-1.0,yf,zf-1.0);" +
    "float n011=gradDot(perm(xi+y11),xf,yf-1.0,zf-1.0);" +
    "float n111=gradDot(perm(xi+1.0+y11),xf-1.0,yf-1.0,zf-1.0);" +
    "float nx00=mix(n000,n100,u),nx10=mix(n010,n110,u);" +
    "float nx01=mix(n001,n101,u),nx11=mix(n011,n111,u);" +
    "return mix(mix(nx00,nx10,v),mix(nx01,nx11,v),w);" +
  "}" +
  "void main(){" +
    "float fx=gl_FragCoord.x-0.5;" +
    "float fy=gl_FragCoord.y-0.5;" +
    "float sx=fx*0.055+uGlassX;" +
    "float sy=fy*0.055+uGlassY;" +
    "float wx=noise(sx*0.55+2.2,sy*0.55,uTime*0.6);" +
    "float wy=noise(sx*0.55,sy*0.55+5.5,uTime*0.6+3.0);" +
    "float px=sx+wx*0.8,py=sy+wy*0.8;" +
    "float n=noise(px,py,uTime*0.55)+noise(px*1.8+9.0,py*1.8,uTime*0.7)*0.28;" +
    "float bloom=noise(sx*0.2+4.0,sy*0.2,uTime*0.35)*0.5+0.5;" +
    "bloom=bloom*bloom*bloom;" +
    "float light=clamp(n*0.48+0.46+bloom*0.28,0.0,1.0);" +
    "float gray=clamp(uDensityBase-light*uDensityRange,0.0,255.0)/255.0;" +
    "gl_FragColor=vec4(gray,gray,gray,1.0);" +
  "}";

var GLASS_COMP_FS =
  "precision highp float;" +
  "uniform sampler2D uFog,uPic,uRank,uWipe;" +
  "uniform float uWipeOn;" +
  "uniform float uOutH,uFogW,uFogH,uPicW,uPicH,uCover,uCoverX,uCoverY;" +
  "uniform float uElite,uTail,uPrevElite,uPrevTail,uFadeNum,uKeepFog,uFadeCount,uArrivedFull;" +
  "void main(){" +
    "float px=gl_FragCoord.x-0.5;" +
    "float py=uOutH-gl_FragCoord.y-0.5;" +
    "float sx=floor((px-uCoverX)/uCover);" +
    "float sy=floor((py-uCoverY)/uCover);" +
    "bool inBounds=sx>=0.0&&sx<uPicW&&sy>=0.0&&sy<uPicH;" +
    "vec2 picUv=vec2((sx+0.5)/uPicW,(sy+0.5)/uPicH);" +
    "vec4 rk=inBounds?texture2D(uRank,picUv):vec4(1.0);" +
    "float rank=floor(rk.r*255.0+0.5)+floor(rk.g*255.0+0.5)*256.0+floor(rk.b*255.0+0.5)*65536.0;" +
    "bool arrived=inBounds&&(rank<uElite||rank>=uTail);" +
    "bool held=inBounds&&(rank<uPrevElite||rank>=uPrevTail);" +
    "bool wiped=inBounds&&uWipeOn>0.5&&texture2D(uWipe,picUv).r>0.5;" +
    "vec3 rgb;" +
    "if(held||(arrived&&uArrivedFull>0.5)||wiped){" +
      "rgb=texture2D(uPic,picUv).rgb;" +
    "}else{" +
      "vec2 fogUv=vec2((min(px*0.25,uFogW-1.0)+0.5)/uFogW,(min(py*0.25,uFogH-1.0)+0.5)/uFogH);" +
      "float fr=texture2D(uFog,fogUv).r;" +
      "if(arrived){" +
        "vec3 pic=texture2D(uPic,picUv).rgb;" +
        "rgb=(pic*uFadeNum+vec3(fr)*uKeepFog)/uFadeCount;" +
      "}else{" +
        "rgb=vec3(fr);" +
      "}" +
    "}" +
    "gl_FragColor=vec4(rgb,1.0);" +
  "}";

function glassGlCompile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function glassGlLink(gl, vsSrc, fsSrc) {
  const vs = glassGlCompile(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = glassGlCompile(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

function glassGlMakeTex(gl, filter, wrap) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return tex;
}

function glassGlSetupResources(gl) {
  glassGlWipeTexReady = false;
  glassGlWipeDirty = true;
  glassGlFogProg = glassGlLink(gl, GLASS_QUAD_VS, GLASS_FOG_FS);
  glassGlCompProg = glassGlLink(gl, GLASS_QUAD_VS, GLASS_COMP_FS);
  if (!glassGlFogProg || !glassGlCompProg) return false;

  glassGlQuad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, glassGlQuad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  glassFogW = Math.max(2, Math.ceil(GLASS_W / GLASS_SCALE));
  glassFogH = Math.max(2, Math.ceil(GLASS_H / GLASS_SCALE));
  glassGlFogTex = glassGlMakeTex(gl, gl.LINEAR, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, glassFogW, glassFogH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

  glassGlFbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, glassGlFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, glassGlFogTex, 0);
  const fboOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!fboOk) return false;

  glassGlPermTex = glassGlMakeTex(gl, gl.NEAREST, gl.REPEAT);
  glassGlPicTex = glassGlMakeTex(gl, gl.NEAREST, gl.CLAMP_TO_EDGE);
  glassGlWipeTex = glassGlMakeTex(gl, gl.LINEAR, gl.CLAMP_TO_EDGE);
  glassGlRankTex = glassGlMakeTex(gl, gl.NEAREST, gl.CLAMP_TO_EDGE);

  glassGlFogLocs = {
    aPos: gl.getAttribLocation(glassGlFogProg, "aPos"),
    uPerm: gl.getUniformLocation(glassGlFogProg, "uPerm"),
    uGlassX: gl.getUniformLocation(glassGlFogProg, "uGlassX"),
    uGlassY: gl.getUniformLocation(glassGlFogProg, "uGlassY"),
    uTime: gl.getUniformLocation(glassGlFogProg, "uTime"),
    uDensityBase: gl.getUniformLocation(glassGlFogProg, "uDensityBase"),
    uDensityRange: gl.getUniformLocation(glassGlFogProg, "uDensityRange"),
  };
  glassGlCompLocs = {
    aPos: gl.getAttribLocation(glassGlCompProg, "aPos"),
    uFog: gl.getUniformLocation(glassGlCompProg, "uFog"),
    uPic: gl.getUniformLocation(glassGlCompProg, "uPic"),
    uRank: gl.getUniformLocation(glassGlCompProg, "uRank"),
    uWipe: gl.getUniformLocation(glassGlCompProg, "uWipe"),
    uWipeOn: gl.getUniformLocation(glassGlCompProg, "uWipeOn"),
    uOutH: gl.getUniformLocation(glassGlCompProg, "uOutH"),
    uFogW: gl.getUniformLocation(glassGlCompProg, "uFogW"),
    uFogH: gl.getUniformLocation(glassGlCompProg, "uFogH"),
    uPicW: gl.getUniformLocation(glassGlCompProg, "uPicW"),
    uPicH: gl.getUniformLocation(glassGlCompProg, "uPicH"),
    uCover: gl.getUniformLocation(glassGlCompProg, "uCover"),
    uCoverX: gl.getUniformLocation(glassGlCompProg, "uCoverX"),
    uCoverY: gl.getUniformLocation(glassGlCompProg, "uCoverY"),
    uElite: gl.getUniformLocation(glassGlCompProg, "uElite"),
    uTail: gl.getUniformLocation(glassGlCompProg, "uTail"),
    uPrevElite: gl.getUniformLocation(glassGlCompProg, "uPrevElite"),
    uPrevTail: gl.getUniformLocation(glassGlCompProg, "uPrevTail"),
    uFadeNum: gl.getUniformLocation(glassGlCompProg, "uFadeNum"),
    uKeepFog: gl.getUniformLocation(glassGlCompProg, "uKeepFog"),
    uFadeCount: gl.getUniformLocation(glassGlCompProg, "uFadeCount"),
    uArrivedFull: gl.getUniformLocation(glassGlCompProg, "uArrivedFull"),
  };

  glassGlPermDirty = true;
  glassGlPicDirty = true;
  glassGlRankDirty = true;
  return true;
}

function glassGlHide() {
  if (glassGlCanvas) glassGlCanvas.style.display = "none";
}

function glassGlInit(canvas) {
  glassGlForced2D = glassIsForced2D();
  if (glassGlForced2D || !canvas || !canvas.parentNode || typeof document === "undefined") return;
  if (!glassGlCanvas) {
    glassGlCanvas = document.createElement("canvas");
    glassGlCanvas.id = "board-gl";
    glassGlCanvas.width = GLASS_W;
    glassGlCanvas.height = GLASS_H;
    glassGlCanvas.setAttribute("aria-hidden", "true");
    glassGlCanvas.style.cssText =
      "position:absolute;z-index:0;left:29.7991%;top:29.6627%;width:40.2902%;height:40.9722%;pointer-events:none;background:#050505;display:none;";
    canvas.parentNode.insertBefore(glassGlCanvas, canvas.nextSibling);

    glassGlCanvas.addEventListener("webglcontextlost", function (e) {
      e.preventDefault();
      glassGlLost = true;
      glassGlHide();
      if (glassPixels && glassImage) glassPaint2D();
    });
    glassGlCanvas.addEventListener("webglcontextrestored", function () {
      glassGlLost = false;
      if (glassGl && glassGlSetupResources(glassGl)) {
        if (glassPixels) glassPaint();
      } else {
        glassGlFailed = true;
        glassGlHide();
      }
    });

    if (typeof MutationObserver !== "undefined" && !glassGlObserver) {
      glassGlObserver = new MutationObserver(function () {
        if (canvas.classList.contains("pieces") || canvas.width !== GLASS_W || canvas.height !== GLASS_H) {
          glassGlHide();
        }
      });
      glassGlObserver.observe(canvas, { attributes: true, attributeFilter: ["class", "width", "height"] });
    }
  }
  try {
    const opts = { alpha: false, depth: false, stencil: false, antialias: false, preserveDrawingBuffer: false, powerPreference: "high-performance" };
    glassGl = glassGlCanvas.getContext("webgl", opts) || glassGlCanvas.getContext("experimental-webgl", opts);
  } catch {
    glassGl = null;
  }
  if (!glassGl || !glassGlSetupResources(glassGl)) {
    glassGlFailed = true;
    glassGlHide();
  }
}

function glassGlSyncTextures(gl) {
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  if (glassGlPermDirty) {
    gl.bindTexture(gl.TEXTURE_2D, glassGlPermTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 256, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, glassPerm.subarray(0, 256));
    glassGlPermDirty = false;
  }
  if (glassGlPicDirty && glassPixels && glassW && glassH) {
    gl.bindTexture(gl.TEXTURE_2D, glassGlPicTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, glassW, glassH, 0, gl.RGBA, gl.UNSIGNED_BYTE, glassPixels);
    glassGlPicDirty = false;
  }
  if (glassGlRankDirty && glassRank && glassW && glassH) {
    const n = glassW * glassH;
    const packed = new Uint8Array(n * 4);
    for (let i = 0; i < n; i += 1) {
      const r = glassRank[i];
      const o = i * 4;
      packed[o] = r & 255;
      packed[o + 1] = (r >>> 8) & 255;
      packed[o + 2] = (r >>> 16) & 255;
      packed[o + 3] = 255;
    }
    gl.bindTexture(gl.TEXTURE_2D, glassGlRankTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, glassW, glassH, 0, gl.RGBA, gl.UNSIGNED_BYTE, packed);
    glassGlRankDirty = false;
  }
  if ((glassGlWipeDirty || !glassGlWipeTexReady) && glassW && glassH) {
    gl.bindTexture(gl.TEXTURE_2D, glassGlWipeTex);
    if (glassWipeMask && glassWipeMask.length === glassW * glassH) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, glassW, glassH, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, glassWipeMask);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array([0]));
    }
    glassGlWipeDirty = false;
    glassGlWipeTexReady = true;
  }
}

function glassPaintWebGL() {
  const gl = glassGl;
  if (!gl || glassGlLost || glassGlFailed || glassGlForced2D || !glassPixels) return false;
  if (gl.isContextLost()) {
    glassGlLost = true;
    glassGlHide();
    return false;
  }
  if (glassGlCanvas.width !== GLASS_W || glassGlCanvas.height !== GLASS_H) {
    glassGlCanvas.width = GLASS_W;
    glassGlCanvas.height = GLASS_H;
  }
  glassGlSyncTextures(gl);

  const densBase = glassOptions.density === "light" ? 138 : glassOptions.density === "deep" ? 62 : 107;
  const densRange = glassOptions.density === "light" ? 86 : glassOptions.density === "deep" ? 56 : 88;

  // Pass 1: 280x161 fog FBO
  gl.bindFramebuffer(gl.FRAMEBUFFER, glassGlFbo);
  gl.viewport(0, 0, glassFogW, glassFogH);
  gl.useProgram(glassGlFogProg);
  gl.bindBuffer(gl.ARRAY_BUFFER, glassGlQuad);
  gl.enableVertexAttribArray(glassGlFogLocs.aPos);
  gl.vertexAttribPointer(glassGlFogLocs.aPos, 2, gl.FLOAT, false, 0, 0);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, glassGlPermTex);
  gl.uniform1i(glassGlFogLocs.uPerm, 0);
  gl.uniform1f(glassGlFogLocs.uGlassX, glassX);
  gl.uniform1f(glassGlFogLocs.uGlassY, glassY);
  gl.uniform1f(glassGlFogLocs.uTime, glassTime);
  gl.uniform1f(glassGlFogLocs.uDensityBase, densBase);
  gl.uniform1f(glassGlFogLocs.uDensityRange, densRange);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  // Pass 2: 1120x641 importance-ordered reveal composite
  const n = glassW * glassH;
  const linear = glassOptions.order !== "classic";
  const visPct = glassOptions.style === "fog" ? glassPercent : Math.max(1, Math.round(glassPercent * 0.22));
  const prev = visPct - 1;
  const elite = linear ? glassBands[visPct] : glassBands[Math.min(visPct, 7)];
  const tail = linear ? n : (visPct > 7 ? glassBands[107 - visPct] : n);
  const prevElite = linear ? glassBands[prev] : glassBands[Math.min(prev, 7)];
  const prevTail = linear ? n : (prev > 7 ? glassBands[107 - prev] : n);
  const fadeNum = glassFade + 1;
  const keepFog = GLASS_FADE_COUNT - fadeNum;

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, GLASS_W, GLASS_H);
  gl.useProgram(glassGlCompProg);
  gl.enableVertexAttribArray(glassGlCompLocs.aPos);
  gl.vertexAttribPointer(glassGlCompLocs.aPos, 2, gl.FLOAT, false, 0, 0);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, glassGlFogTex);
  gl.uniform1i(glassGlCompLocs.uFog, 0);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, glassGlPicTex);
  gl.uniform1i(glassGlCompLocs.uPic, 1);
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, glassGlRankTex);
  gl.uniform1i(glassGlCompLocs.uRank, 2);
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, glassGlWipeTex);
  gl.uniform1i(glassGlCompLocs.uWipe, 3);
  gl.uniform1f(glassGlCompLocs.uWipeOn, glassWipeAny ? 1.0 : 0.0);

  gl.uniform1f(glassGlCompLocs.uOutH, GLASS_H);
  gl.uniform1f(glassGlCompLocs.uFogW, glassFogW);
  gl.uniform1f(glassGlCompLocs.uFogH, glassFogH);
  gl.uniform1f(glassGlCompLocs.uPicW, glassW);
  gl.uniform1f(glassGlCompLocs.uPicH, glassH);
  gl.uniform1f(glassGlCompLocs.uCover, glassCover);
  gl.uniform1f(glassGlCompLocs.uCoverX, glassCoverX);
  gl.uniform1f(glassGlCompLocs.uCoverY, glassCoverY);
  gl.uniform1f(glassGlCompLocs.uElite, elite);
  gl.uniform1f(glassGlCompLocs.uTail, tail);
  gl.uniform1f(glassGlCompLocs.uPrevElite, prevElite);
  gl.uniform1f(glassGlCompLocs.uPrevTail, prevTail);
  gl.uniform1f(glassGlCompLocs.uFadeNum, fadeNum);
  gl.uniform1f(glassGlCompLocs.uKeepFog, keepFog);
  gl.uniform1f(glassGlCompLocs.uFadeCount, GLASS_FADE_COUNT);
  gl.uniform1f(glassGlCompLocs.uArrivedFull, fadeNum === GLASS_FADE_COUNT ? 1.0 : 0.0);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  if (glassGlCanvas.style.display === "none") glassGlCanvas.style.display = "";
  return true;
}

function glassBind(canvas, context) {
  glassCanvas = canvas;
  glassCtx = context;
  glassGlInit(canvas);
}

function glassReady() {
  return !!glassPixels;
}

function glassCaption() {
  const fading = glassFade < GLASS_FADE_LAST ? ", fading in" : "";
  if (glassPercent <= 7) return "Most important " + glassPercent + "%" + fading;
  return "Most important 7%, then least important " + (glassPercent - 7) + "%" + fading;
}

function glassAtEnd() {
  return glassPercent >= 100 && glassFade >= GLASS_FADE_LAST;
}

function glassCanStep(dir) {
  if (!glassPixels) return false;
  if (dir > 0) return glassFade < GLASS_FADE_LAST || glassPercent < 100;
  return glassPercent > 1;
}

function glassBlur(src, width, height, radius) {
  // Separable box blur with a running sum along each line. The window holds the
  // same clamped samples as before, added in the same order, so the result is
  // identical, but the cost no longer grows with the radius.
  const span = radius * 2 + 1;
  const horizontal = new Float32Array(src.length);
  const vertical = new Float32Array(src.length);
  const clampX = new Int32Array(width + span);
  for (let k = 0; k < width + span; k += 1) clampX[k] = Math.min(width - 1, Math.max(0, k - radius));
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let k = 0; k < span; k += 1) {
      const i = (row + clampX[k]) * 3;
      r += src[i];
      g += src[i + 1];
      b += src[i + 2];
    }
    for (let x = 0; x < width; x += 1) {
      const o = (row + x) * 3;
      horizontal[o] = r / span;
      horizontal[o + 1] = g / span;
      horizontal[o + 2] = b / span;
      if (x + 1 < width) {
        const out = (row + clampX[x]) * 3;
        const inn = (row + clampX[x + span]) * 3;
        r += src[inn] - src[out];
        g += src[inn + 1] - src[out + 1];
        b += src[inn + 2] - src[out + 2];
      }
    }
  }
  const clampY = new Int32Array(height + span);
  for (let k = 0; k < height + span; k += 1) clampY[k] = Math.min(height - 1, Math.max(0, k - radius));
  for (let x = 0; x < width; x += 1) {
    let r = 0;
    let g = 0;
    let b = 0;
    for (let k = 0; k < span; k += 1) {
      const i = (clampY[k] * width + x) * 3;
      r += horizontal[i];
      g += horizontal[i + 1];
      b += horizontal[i + 2];
    }
    for (let y = 0; y < height; y += 1) {
      const o = (y * width + x) * 3;
      vertical[o] = r / span;
      vertical[o + 1] = g / span;
      vertical[o + 2] = b / span;
      if (y + 1 < height) {
        const out = (clampY[y] * width + x) * 3;
        const inn = (clampY[y + span] * width + x) * 3;
        r += horizontal[inn] - horizontal[out];
        g += horizontal[inn + 1] - horizontal[out + 1];
        b += horizontal[inn + 2] - horizontal[out + 2];
      }
    }
  }
  return vertical;
}

function glassSeed(seed) {
  const source = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) source[i] = i;
  let state = (seed >>> 0) || 1;
  for (let i = 255; i > 0; i -= 1) {
    state = Math.imul(state ^ (state >>> 15), state | 1) >>> 0;
    state ^= (state + Math.imul(state ^ (state >>> 7), 0x6d2b79f5)) >>> 0;
    const j = state % (i + 1);
    const swap = source[i];
    source[i] = source[j];
    source[j] = swap;
  }
  for (let i = 0; i < 512; i += 1) glassPerm[i] = source[i & 255];
  glassGlPermDirty = true;
}

function glassHash(text) {
  let hash = 2166136261;
  const value = String(text || "");
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function glassFadeCurve(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function glassDot(hash, x, y, z) {
  const i = (hash % 12) * 3;
  return GLASS_GRAD[i] * x + GLASS_GRAD[i + 1] * y + GLASS_GRAD[i + 2] * z;
}

function glassNoise(x, y, z) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const xf = x - x0;
  const yf = y - y0;
  const zf = z - z0;
  const u = glassFadeCurve(xf);
  const v = glassFadeCurve(yf);
  const w = glassFadeCurve(zf);
  const xi = x0 & 255;
  const yi = y0 & 255;
  const zi = z0 & 255;
  const p0 = glassPerm[zi];
  const p1 = glassPerm[zi + 1];
  const y00 = glassPerm[yi + p0];
  const y10 = glassPerm[yi + 1 + p0];
  const y01 = glassPerm[yi + p1];
  const y11 = glassPerm[yi + 1 + p1];
  const n000 = glassDot(glassPerm[xi + y00], xf, yf, zf);
  const n100 = glassDot(glassPerm[xi + 1 + y00], xf - 1, yf, zf);
  const n010 = glassDot(glassPerm[xi + y10], xf, yf - 1, zf);
  const n110 = glassDot(glassPerm[xi + 1 + y10], xf - 1, yf - 1, zf);
  const n001 = glassDot(glassPerm[xi + y01], xf, yf, zf - 1);
  const n101 = glassDot(glassPerm[xi + 1 + y01], xf - 1, yf, zf - 1);
  const n011 = glassDot(glassPerm[xi + y11], xf, yf - 1, zf - 1);
  const n111 = glassDot(glassPerm[xi + 1 + y11], xf - 1, yf - 1, zf - 1);
  const nx00 = n000 + u * (n100 - n000);
  const nx10 = n010 + u * (n110 - n010);
  const nx01 = n001 + u * (n101 - n001);
  const nx11 = n011 + u * (n111 - n011);
  const nxy0 = nx00 + v * (nx10 - nx00);
  const nxy1 = nx01 + v * (nx11 - nx01);
  return nxy0 + w * (nxy1 - nxy0);
}

function glassFillFog() {
  glassFogW = Math.max(2, Math.ceil(GLASS_W / GLASS_SCALE));
  glassFogH = Math.max(2, Math.ceil(GLASS_H / GLASS_SCALE));
  if (!glassFog || glassFog.length !== glassFogW * glassFogH) {
    glassFog = new Uint8ClampedArray(glassFogW * glassFogH);
  }
  const t = glassTime;
  for (let y = 0; y < glassFogH; y += 1) {
    for (let x = 0; x < glassFogW; x += 1) {
      const sx = x * 0.055 + glassX;
      const sy = y * 0.055 + glassY;
      const wx = glassNoise(sx * 0.55 + 2.2, sy * 0.55, t * 0.6);
      const wy = glassNoise(sx * 0.55, sy * 0.55 + 5.5, t * 0.6 + 3);
      const px = sx + wx * 0.8;
      const py = sy + wy * 0.8;
      let n = glassNoise(px, py, t * 0.55);
      n += glassNoise(px * 1.8 + 9, py * 1.8, t * 0.7) * 0.28;
      let bloom = glassNoise(sx * 0.2 + 4, sy * 0.2, t * 0.35) * 0.5 + 0.5;
      bloom = bloom * bloom * bloom;
      let light = n * 0.48 + 0.46 + bloom * 0.28;
      if (light < 0) light = 0;
      if (light > 1) light = 1;
      const gray = glassOptions.density === "light" ? (138 - light * 86) : glassOptions.density === "deep" ? (62 - light * 56) : (107 - light * 88);
      const o = y * glassFogW + x;
      glassFog[o] = gray;
    }
  }
}

function glassFit() {
  if (!glassW || !glassH) {
    glassCover = 1;
    glassCoverX = 0;
    glassCoverY = 0;
    glassBuildTables();
    return;
  }
  // Height always fills the oval, which crops pictures wider than the hole.
  // Autoscale shrinks those until the whole picture is inside, leaving gaps
  // above and below. Taller pictures already fit, with gaps on the sides.
  const fitH = GLASS_H / glassH;
  const fitW = GLASS_W / glassW;
  if (glassAutoscale && fitW < fitH) {
    glassCover = fitW;
    glassCoverX = 0;
    glassCoverY = (GLASS_H - glassH * fitW) / 2;
    glassBuildTables();
    return;
  }
  glassCover = fitH;
  glassCoverX = (GLASS_W - glassW * fitH) / 2;
  glassCoverY = 0;
  glassBuildTables();
}

// Per-column and per-row lookups for glassPaint. They depend only on the
// picture size and the fit, so they are rebuilt in glassFit instead of being
// recomputed for every pixel of every frame.
var glassMapX = null;
var glassMapY = null;
var glassFogX0 = null;
var glassFogX1 = null;
var glassFogTx = null;
var glassFogY0 = null;
var glassFogY1 = null;
var glassFogTy = null;

function glassBuildTables() {
  const fogW = Math.max(2, Math.ceil(GLASS_W / GLASS_SCALE));
  const fogH = Math.max(2, Math.ceil(GLASS_H / GLASS_SCALE));
  if (!glassMapX || glassMapX.length !== GLASS_W) {
    glassMapX = new Int32Array(GLASS_W);
    glassFogX0 = new Int32Array(GLASS_W);
    glassFogX1 = new Int32Array(GLASS_W);
    glassFogTx = new Float64Array(GLASS_W);
    glassMapY = new Int32Array(GLASS_H);
    glassFogY0 = new Int32Array(GLASS_H);
    glassFogY1 = new Int32Array(GLASS_H);
    glassFogTy = new Float64Array(GLASS_H);
  }
  const maxX = fogW - 1;
  const maxY = fogH - 1;
  for (let x = 0; x < GLASS_W; x += 1) {
    const ix = (x - glassCoverX) / glassCover;
    glassMapX[x] = !glassW || ix < 0 || ix >= glassW ? -1 : ix | 0;
    const fx = x / GLASS_SCALE;
    let x0 = fx | 0;
    let tx = fx - x0;
    if (x0 >= maxX) {
      x0 = maxX;
      tx = 0;
    }
    glassFogX0[x] = x0;
    glassFogX1[x] = x0 === maxX ? maxX : x0 + 1;
    glassFogTx[x] = tx;
  }
  for (let y = 0; y < GLASS_H; y += 1) {
    const iy = (y - glassCoverY) / glassCover;
    glassMapY[y] = !glassH || iy < 0 || iy >= glassH ? -1 : (iy | 0) * glassW;
    const fy = y / GLASS_SCALE;
    let y0 = fy | 0;
    let ty = fy - y0;
    if (y0 >= maxY) {
      y0 = maxY;
      ty = 0;
    }
    glassFogY0[y] = y0 * fogW;
    glassFogY1[y] = (y0 === maxY ? maxY : y0 + 1) * fogW;
    glassFogTy[y] = ty;
  }
}

function glassAt(x, y) {
  const ix = (x - glassCoverX) / glassCover;
  const iy = (y - glassCoverY) / glassCover;
  if (ix < 0 || iy < 0 || ix >= glassW || iy >= glassH) return -1;
  return (iy | 0) * glassW + (ix | 0);
}

function glassPrepare(bytes, width, height, seedText) {
  glassW = width;
  glassH = height;
  const n = width * height;
  const src = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) {
    src[i * 3] = bytes[i * 4];
    src[i * 3 + 1] = bytes[i * 4 + 1];
    src[i * 3 + 2] = bytes[i * 4 + 2];
  }
  const blurred = glassBlur(src, width, height, 4);
  const score = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const dr = src[i * 3] - blurred[i * 3];
    const dg = src[i * 3 + 1] - blurred[i * 3 + 1];
    const db = src[i * 3 + 2] - blurred[i * 3 + 2];
    score[i] = Math.hypot(dr, dg, db);
  }
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i += 1) order[i] = i;
  order.sort((a, b) => score[b] - score[a] || a - b);
  glassBaseRank = new Uint32Array(n);
  for (let rank = 0; rank < n; rank += 1) glassBaseRank[order[rank]] = rank;
  glassLastSeed = glassHash(seedText);
  glassApplyOrder();
  glassBands = new Uint32Array(101);
  for (let band = 0; band <= 100; band += 1) glassBands[band] = Math.round(n * band / 100);
  glassPixels = bytes;
  const seed = glassHash(seedText);
  glassSeed(seed);
  glassX = (seed % 997) / 10;
  glassY = (seed % 577) / 10;
  glassTime = 0;
  glassClock = 0;
  glassRevealMs = 0;
  glassPercent = 1;
  glassFade = GLASS_FADE_LAST;
  glassWipeReset();
  glassFit();
  glassCanvas.width = GLASS_W;
  glassCanvas.height = GLASS_H;
  glassImage = glassCtx.createImageData(GLASS_W, GLASS_H);
  glassFog = null;
  glassGlPicDirty = true;
  glassGlRankDirty = true;
  glassGlPermDirty = true;
}

function glassApplyOrder() {
  if (!glassBaseRank || !glassW || !glassH) return;
  const n = glassW * glassH;
  const mode = glassOptions.order;
  if (mode === "classic") {
    glassRank = glassBaseRank;
    return;
  }
  if (mode === "reverse") {
    glassRank = new Uint32Array(n);
    for (let i = 0; i < n; i += 1) glassRank[i] = (n - 1) - glassBaseRank[i];
    return;
  }
  if (mode === "center") {
    const cx = (glassW - 1) * 0.5;
    const cy = (glassH - 1) * 0.5;
    const dist = new Float32Array(n);
    const idx = new Uint32Array(n);
    for (let y = 0, i = 0; y < glassH; y += 1) {
      const dy = (y - cy) / Math.max(1, cy);
      for (let x = 0; x < glassW; x += 1, i += 1) {
        const dx = (x - cx) / Math.max(1, cx);
        dist[i] = dx * dx + dy * dy;
        idx[i] = i;
      }
    }
    idx.sort((a, b) => dist[a] - dist[b] || a - b);
    glassRank = new Uint32Array(n);
    for (let r = 0; r < n; r += 1) glassRank[idx[r]] = r;
    return;
  }
  // scatter: deterministic seeded Fisher-Yates rank permutation
  const perm = new Uint32Array(n);
  for (let i = 0; i < n; i += 1) perm[i] = i;
  let s = (glassLastSeed >>> 0) || 1;
  for (let i = n - 1; i > 0; i -= 1) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    const j = (s >>> 0) % (i + 1);
    const tmp = perm[i];
    perm[i] = perm[j];
    perm[j] = tmp;
  }
  glassRank = perm;
}

function glassSetOptions(opts) {
  if (!opts || typeof opts !== "object") return;
  let orderChanged = false;
  if (opts.speed && GLASS_SPEED_MS[opts.speed]) {
    glassOptions.speed = opts.speed;
    GLASS_DRAW_MS = GLASS_SPEED_MS[opts.speed] / (99 * GLASS_FADE_COUNT);
  }
  if (opts.density === "light" || opts.density === "classic" || opts.density === "deep") {
    glassOptions.density = opts.density;
  }
  if (opts.order === "classic" || opts.order === "reverse" || opts.order === "center" || opts.order === "scatter") {
    if (glassOptions.order !== opts.order) orderChanged = true;
    glassOptions.order = opts.order;
  }
  if (opts.style === "fog" || opts.style === "epicycle" || opts.style === "epicycle-lite") {
    glassOptions.style = opts.style;
    if (typeof window !== "undefined" && window.LookingGlassEpicycle) {
      window.LookingGlassEpicycle.setStyle(glassOptions.style);
    }
  }
  if (orderChanged && glassBaseRank) { glassApplyOrder(); glassGlRankDirty = true; }
  if (glassPixels && glassImage) glassPaint();
}

function glassGetOptions() {
  return { speed: glassOptions.speed, density: glassOptions.density, order: glassOptions.order, style: glassOptions.style };
}

function glassPaint() {
  if (!glassPixels || !glassImage) return;
  if (!glassPaintWebGL()) glassPaint2D();
  if (typeof window !== "undefined" && window.LookingGlassEpicycle) {
    window.LookingGlassEpicycle.onGlassPaint();
  }
}

function glassPaint2D() {
  if (!glassPixels || !glassImage) return;
  if (!glassMapX) glassBuildTables();
  glassFillFog();
  const n = glassW * glassH;
  const linear = glassOptions.order !== "classic";
  const visPct = glassOptions.style === "fog" ? glassPercent : Math.max(1, Math.round(glassPercent * 0.22));
  const prev = visPct - 1;
  const elite = linear ? glassBands[visPct] : glassBands[Math.min(visPct, 7)];
  const tail = linear ? n : (visPct > 7 ? glassBands[107 - visPct] : n);
  const prevElite = linear ? glassBands[prev] : glassBands[Math.min(prev, 7)];
  const prevTail = linear ? n : (prev > 7 ? glassBands[107 - prev] : n);
  const fadeNum = glassFade + 1;
  const keepFog = GLASS_FADE_COUNT - fadeNum;
  const arrivedFull = fadeNum === GLASS_FADE_COUNT;
  const out = glassImage.data;
  const fog = glassFog;
  const pixels = glassPixels;
  const rankOf = glassRank;
  const wipeOn = glassWipeAny && glassWipeMask && glassWipeMask.length === n;
  for (let y = 0, i = 0; y < GLASS_H; y += 1) {
    const ty = glassFogTy[y];
    const sty = 1 - ty;
    const row0 = glassFogY0[y];
    const row1 = glassFogY1[y];
    const mapY = glassMapY[y];
    for (let x = 0; x < GLASS_W; x += 1, i += 1) {
      const d = i * 4;
      const mapX = glassMapX[x];
      const at = mapX < 0 || mapY < 0 ? -1 : mapY + mapX;
      const rank = at < 0 ? n : rankOf[at];
      const arrived = at >= 0 && (rank < elite || rank >= tail);
      const held = at >= 0 && (rank < prevElite || rank >= prevTail);
      const wiped = wipeOn && at >= 0 && glassWipeMask[at] > 127;
      if (held || (arrived && arrivedFull) || wiped) {
        const s = at * 4;
        out[d] = pixels[s];
        out[d + 1] = pixels[s + 1];
        out[d + 2] = pixels[s + 2];
      } else {
        // The fog is gray, so all three channels are the same and one blend is enough.
        const tx = glassFogTx[x];
        const stx = 1 - tx;
        const x0 = glassFogX0[x];
        const x1 = glassFogX1[x];
        const fr = fog[row0 + x0] * stx * sty + fog[row0 + x1] * tx * sty + fog[row1 + x0] * stx * ty + fog[row1 + x1] * tx * ty;
        if (arrived) {
          const s = at * 4;
          out[d] = (pixels[s] * fadeNum + fr * keepFog) / GLASS_FADE_COUNT;
          out[d + 1] = (pixels[s + 1] * fadeNum + fr * keepFog) / GLASS_FADE_COUNT;
          out[d + 2] = (pixels[s + 2] * fadeNum + fr * keepFog) / GLASS_FADE_COUNT;
        } else {
          out[d] = fr;
          out[d + 1] = fr;
          out[d + 2] = fr;
        }
      }
      out[d + 3] = 255;
    }
  }
  glassCtx.putImageData(glassImage, 0, 0);
}

function glassShowClear() {
  glassGlHide();
  if (typeof window !== "undefined" && window.LookingGlassEpicycle) {
    window.LookingGlassEpicycle.onGlassClear();
  }
  if (!glassPixels || !glassCanvas) return;
  glassCanvas.width = GLASS_W;
  glassCanvas.height = GLASS_H;
  const sx = (0 - glassCoverX) / glassCover;
  const sy = (0 - glassCoverY) / glassCover;
  const sw = GLASS_W / glassCover;
  const sh = GLASS_H / glassCover;
  const source = document.createElement("canvas");
  source.width = glassW;
  source.height = glassH;
  source.getContext("2d").putImageData(new ImageData(glassPixels, glassW, glassH), 0, 0);
  glassCtx.fillStyle = "#050505";
  glassCtx.fillRect(0, 0, GLASS_W, GLASS_H);
  glassCtx.drawImage(source, sx, sy, sw, sh, 0, 0, GLASS_W, GLASS_H);
}

function glassForward() {
  if (glassAtEnd()) return false;
  glassFade += 1;
  if (glassFade === GLASS_FADE_COUNT) {
    glassFade = 0;
    glassPercent += 1;
  }
  return true;
}

function glassStep(dir) {
  if (!glassPixels) return false;
  if (dir > 0) {
    if (glassFade < GLASS_FADE_LAST) {
      glassFade = GLASS_FADE_LAST;
      return true;
    }
    if (glassPercent >= 100) return false;
    glassPercent += 1;
    glassFade = GLASS_FADE_LAST;
    return true;
  }
  if (glassFade < GLASS_FADE_LAST) {
    if (glassPercent <= 1) return false;
    glassPercent -= 1;
    glassFade = GLASS_FADE_LAST;
    return true;
  }
  if (glassPercent <= 1) return false;
  glassPercent -= 1;
  glassFade = GLASS_FADE_LAST;
  return true;
}

function glassRestart() {
  glassPercent = 1;
  glassFade = 0;
  glassRevealMs = 0;
  glassWipeReset();
}

function glassWipeReset() {
  glassWipeMask = glassW && glassH ? new Uint8Array(glassW * glassH) : null;
  glassWipeCount = 0;
  glassWipeAny = false;
  glassWipeNudge = 0;
  glassGlWipeDirty = true;
}

/* Wipe a soft disc centred at picture pixel (cx, cy). Returns newly wiped pixels. */
function glassWipeAt(cx, cy, radius) {
  if (!glassPixels || !glassW || !glassH) return 0;
  if (!glassWipeMask || glassWipeMask.length !== glassW * glassH) glassWipeReset();
  const r = Math.max(2, radius);
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(glassW - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(glassH - 1, Math.ceil(cy + r));
  let added = 0;
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > r) continue;
      const v = d < r * 0.7 ? 255 : Math.round(255 * (1 - (d - r * 0.7) / (r * 0.3)));
      const i = y * glassW + x;
      if (v > glassWipeMask[i]) {
        if (glassWipeMask[i] <= 127 && v > 127) {
          glassWipeCount += 1;
          added += 1;
        }
        glassWipeMask[i] = v;
      }
    }
  }
  if (added) {
    glassWipeAny = true;
    glassGlWipeDirty = true;
  }
  return added;
}

function glassWipeFraction() {
  if (!glassW || !glassH) return 0;
  return glassWipeCount / (glassW * glassH);
}

/* Map a point on the board (fractions 0..1 of the board box) to picture pixels. */
function glassBoardToPicture(fx, fy) {
  const px = fx * GLASS_W;
  const py = fy * GLASS_H;
  return {
    x: (px - glassCoverX) / glassCover,
    y: (py - glassCoverY) / glassCover,
    scale: glassCover,
  };
}

/* Nudge the overall reveal forward by a fractional percent. */
function glassWipeNudgeBy(amount) {
  glassWipeNudge += amount;
  let moved = false;
  while (glassWipeNudge >= 1 && glassPercent < 100) {
    glassWipeNudge -= 1;
    glassPercent += 1;
    glassFade = GLASS_FADE_LAST;
    moved = true;
  }
  return moved;
}

function glassAdvance(percent) {
  if (!glassPixels) return;
  const amount = Math.max(1, Math.round(percent || 6));
  for (let i = 0; i < amount; i += 1) {
    glassFade = GLASS_FADE_LAST;
    if (glassPercent >= 100) break;
    glassPercent += 1;
  }
  glassRevealMs = 0;
  glassPaint();
}

function glassPushBack(percent) {
  if (!glassPixels) return;
  const amount = Math.max(1, Math.round(percent || 5));
  glassPercent = Math.max(1, glassPercent - amount);
  glassFade = GLASS_FADE_LAST;
  glassRevealMs = 0;
  glassPaint();
}

function glassTick(active, running, speedScale) {
  const now = performance.now();
  const dt = glassClock ? Math.min(0.1, (now - glassClock) / 1000) : 0;
  glassClock = now;
  if (!active || !glassPixels) return "";
  const reducedMotion = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reducedMotion) glassTime += dt * GLASS_SPEED;
  let changed = false;
  let finished = false;
  const scale = speedScale === undefined ? 1 : Math.max(0, speedScale);
  if (running && scale > 0) {
    glassRevealMs += dt * 1000 * scale;
    while (glassRevealMs >= GLASS_DRAW_MS) {
      glassRevealMs -= GLASS_DRAW_MS;
      if (!glassForward()) {
        finished = true;
        break;
      }
      changed = true;
    }
  }
  if ((glassAtEnd() && !running && !finished) || (reducedMotion && !changed && !finished)) return "";
  // Nothing is visible while the tab is hidden. The clock and the reveal still
  // advance, and the next tick after the tab is shown paints the current state.
  if (typeof document !== "undefined" && document.hidden) {
    if (finished) return "end";
    return changed ? "step" : "";
  }
  glassPaint();
  if (finished) return "end";
  return changed ? "step" : "";
}
