const vertex = `
attribute vec2 aPosition;
varying vec2 vUV;

void main() {
  vUV = aPosition * vec2(.5, -.5) + .5;
  gl_Position = vec4(aPosition, 0., 1.);
}`;

const fragment = `
precision highp float;
varying vec2 vUV;
uniform sampler2D uLetters;
uniform vec2 uSize;
uniform vec2 uDirection;
uniform vec2 uHead;
uniform float uScale;
uniform float uIntensity;

float letters(vec2 offset) {
  return texture2D(uLetters, vUV + offset * uScale / uSize).a;
}

void main() {
  vec2 p = (vUV * uSize - uHead) / uScale;
  float along = -dot(p, uDirection);
  float across = dot(p, vec2(-uDirection.y, uDirection.x));
  float behind = max(along, 0.);
  float d2 = dot(p, p);
  if (d2 > 160000. && (along < 0. || abs(across) > 48.)) {
    gl_FragColor = vec4(0., 0., 0., 1.);
    return;
  }
  float r = sqrt(d2);
  float wake = exp(-behind / 105.) * smoothstep(-3., 4., along);
  float spread = 1. + behind * .04;
  float trail = abs(across) / spread;
  vec3 ice = vec3(.54, .77, 1.);
  vec3 violet = vec3(.34, .24, .93);
  vec3 hue = mix(ice, violet, smoothstep(0., 210., behind));
  float halo = exp(-r / 45.) + .42 * exp(-d2 / 18500.);
  vec2 ray = p * inversesqrt(d2 + 450.);
  float shade = letters(-ray * 4.) * .50
              + letters(-ray * 8.) * .32
              + letters(-ray * 12.) * .18;
  float rim = max(0., letters(ray * 2.4) - letters(-ray * 1.6));
  vec3 light = mix(violet, ice, exp(-r / 70.)) * halo * .44;
  light += hue * .32 * wake * exp(-trail * .56);
  light *= 1. - shade;
  light += ice * rim * halo * .92;
  light += hue * wake * (exp(-abs(across) * 1.75) * 1.45 + .6 * exp(-trail * 2.8));
  light += ice * (1.3 * exp(-r / 6.) + .3 * exp(-r / 18.));
  light += vec3(1., .98, .97) * 2.1 * exp(-d2 / 8.);
  light += ice * exp(-abs(p.y) * 1.35 - abs(p.x) / 18.);
  light += ice * exp(-abs(p.x) * 1.65 - abs(p.y) / 9.);
  vec2 edge = min(vUV, 1. - vUV) * uSize / uScale;
  float fade = smoothstep(0., 65., min(edge.x, edge.y));
  gl_FragColor = vec4(light * uIntensity * fade, 1.);
}`;

function createProgram(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Shooting star shader unavailable.', gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function paintTitle(title, canvas, gl) {
  const box = canvas.getBoundingClientRect();
  const ratio = Math.min(devicePixelRatio, 1.5);
  canvas.width = Math.round(box.width * ratio);
  canvas.height = Math.round(box.height * ratio);
  gl.viewport(0, 0, canvas.width, canvas.height);

  const mask = document.createElement('canvas');
  mask.width = canvas.width;
  mask.height = canvas.height;
  const ctx = mask.getContext('2d');
  const style = getComputedStyle(title);
  ctx.scale(ratio, ratio);
  ctx.font = style.fontSize + ' ' + style.fontFamily;
  ctx.letterSpacing = style.letterSpacing;
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 3 * ratio;
  const range = document.createRange();
  for (const node of title.childNodes) {
    if (node.nodeType !== Node.TEXT_NODE) continue;
    range.selectNodeContents(node);
    const line = range.getBoundingClientRect();
    const ascent = ctx.measureText(node.data).fontBoundingBoxAscent;
    ctx.fillText(node.data, line.left - box.left, line.top - box.top + ascent);
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
  return { width: box.width, height: box.height, titleHeight: title.offsetHeight, scale: Math.min(1, parseFloat(style.fontSize) / 96) };
}

export function createShootingStar(title, reducedMotion, light) {
  const canvas = document.createElement('canvas');
  canvas.className = 'hero-star';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return;
  title.prepend(canvas);

  let uniforms;
  function initialize() {
    const program = createProgram(gl, vertex, fragment);
    if (!program) return;
    gl.useProgram(program);
    const names = ['uSize', 'uDirection', 'uHead', 'uScale', 'uIntensity'];
    uniforms = Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)]));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  let visible = false;
  let timer = 0;
  let frame = 0;
  let layout;
  let first = true;

  function stop() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    canvas.style.visibility = 'hidden';
    light.fill(0);
  }

  function fly() {
    if (!uniforms) initialize();
    if (!uniforms) return;
    layout ??= paintTitle(title, canvas, gl);
    const { width, height, titleHeight, scale } = layout;
    const dx = width * (first || Math.random() > .35 ? 1 : -1);
    const dy = titleHeight * (.65 + Math.random() * .24);
    const offset = first ? 0 : (Math.random() - .5) * titleHeight * .33;
    const distance = Math.hypot(dx, dy);
    const duration = Math.min(2050, 1150 + distance * .62);
    gl.uniform2f(uniforms.uSize, width, height);
    gl.uniform2f(uniforms.uDirection, dx / distance, dy / distance);
    gl.uniform1f(uniforms.uScale, scale);
    first = false;
    const start = performance.now();

    function animate(now) {
      const t = Math.max(0, (now - start) / duration);
      if (t >= 1) {
        schedule();
        return;
      }
      const x = (t - .5) * dx;
      const y = offset + (t - .5) * dy;
      const intensity = Math.min(1, t * 7, (1 - t) * 5);
      gl.uniform2f(uniforms.uHead, width / 2 + x, height / 2 + y);
      gl.uniform1f(uniforms.uIntensity, intensity);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      light[0] = x / width * 2;
      light[1] = intensity;
      frame = requestAnimationFrame(animate);
    }
    canvas.style.visibility = 'visible';
    frame = requestAnimationFrame(animate);
  }

  function schedule() {
    stop();
    if (visible && !document.hidden && !reducedMotion.matches && !gl.isContextLost()) {
      timer = setTimeout(fly, first ? 1600 : 10000 + Math.random() * 6000);
    }
  }

  new ResizeObserver(() => {
    layout = null;
    schedule();
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  }).observe(title);
  document.addEventListener('visibilitychange', schedule);
  reducedMotion.addEventListener('change', schedule);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    stop();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    uniforms = null;
    layout = null;
    schedule();
  });
}
