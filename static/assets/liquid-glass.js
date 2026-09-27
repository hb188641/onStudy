/* Onstudy lifecycle adapter for @avenra/liquid-glass (MIT).
 * Optical math and SVG pipeline live in vendor/avenra-liquid-glass.
 * No screenshots, duplicate content, polling, or continuous rendering loop. */
(() => {
  'use strict';
  const optics = window.OnstudyGlassOptics;
  const selector = '.nav-sections,.mobile-tabs,#context-dock>.glass-surface,.account-menu,.account-toggle,.guide-nav.moving-selection,.login-shell>.login,[data-liquid-glass]';
  const surfaces = new Map();
  const accessibility = matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = matchMedia('(hover: hover) and (pointer: fine)');
  const supported = !!optics?.supportsBackdropFilter();
  let frame = 0, lightFrame = 0, lightTarget = null, lightPoint = null;
  const enabled = () => document.documentElement.dataset.glass !== 'off' && !accessibility.matches;
  const observer = new ResizeObserver(sync);

  function dispose(el, entry) {
    entry.svg?.remove();
    observer.unobserve(el);
    el.style.removeProperty('--glass-refraction');
    delete el.dataset.glassRenderer;
    surfaces.delete(el);
  }

  function render(el) {
    el.classList.add('liquid-glass');
    if (!el.getClientRects().length) return;
    if (!supported) { el.dataset.glassRenderer = 'css'; return; }
    const width = Math.round(el.clientWidth), height = Math.round(el.clientHeight);
    if (!width || !height) return;
    const style = getComputedStyle(el);
    const radius = Math.min(parseFloat(style.borderTopLeftRadius) || 0, width / 2, height / 2);
    const opticalBlur = Math.max(.1, parseFloat(style.getPropertyValue('--glass-optical-blur')) || .7);
    const bezelWidth = Math.min(14, radius * .65);
    if (bezelWidth < 1) return;
    const signature = `${width}:${height}:${radius}:${opticalBlur}`;
    let entry = surfaces.get(el);
    if (entry?.signature === signature) return;
    try {
      const maps = optics.buildMaps({width, height, radius, bezelWidth, glassThickness: 38, refractiveIndex: 1.5, profile: 'convexSquircle'});
      if (!entry) {
        const id = optics.nextFilterId('onstudy-glass');
        const {svg, refs} = optics.createFilterSVG({filterId: id, width, height, blur: opticalBlur, scale: maps.maxDisplacement, saturation: 1.12, specularSlope: .48, filterMode: 'screen'});
        // Smooth the displacement field itself; keep backdrop details sharp.
        const fieldSoftness = document.createElementNS('http://www.w3.org/2000/svg', 'feGaussianBlur');
        fieldSoftness.setAttribute('in', 'displacement_map');
        fieldSoftness.setAttribute('stdDeviation', '.55');
        fieldSoftness.setAttribute('result', 'smooth_displacement');
        refs.dispMapEl.before(fieldSoftness);
        refs.dispMapEl.setAttribute('in2', 'smooth_displacement');
        // Definitions must be outside a hidden panel and outside the filtered subtree.
        document.body.append(svg);
        entry = {svg, refs, id};
        surfaces.set(el, entry);
        observer.observe(el);
      }
      for (const img of [entry.refs.dispImgEl, entry.refs.specImgEl]) {
        img.setAttribute('width', width); img.setAttribute('height', height);
      }
      entry.refs.blurEl.setAttribute('stdDeviation', String(opticalBlur));
      optics.injectImages(entry.refs, maps.dispUrl, maps.specUrl);
      optics.setScale(entry.refs, maps.maxDisplacement);
      entry.signature = signature;
      el.style.setProperty('--glass-refraction', `url("#${entry.id}")`);
      el.dataset.glassRenderer = 'refraction';
    } catch (error) {
      if (entry) dispose(el, entry);
      el.dataset.glassRenderer = 'css';
      console.warn('Liquid Glass: using CSS material.', error);
    }
  }

  function sync() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      for (const [el, entry] of surfaces) {
        if (!el.isConnected || !el.matches(selector) || !el.getClientRects().length || !enabled()) dispose(el, entry);
      }
      const nodes = document.querySelectorAll(selector);
      nodes.forEach(el => el.classList.add('liquid-glass'));
      if (enabled()) nodes.forEach(render);
      else clearLight();
    });
  }

  function clearLight() {
    cancelAnimationFrame(lightFrame); lightFrame = 0;
    if (lightTarget) {
      lightTarget.style.removeProperty('--light-x');
      lightTarget.style.removeProperty('--light-y');
    }
    lightTarget = lightPoint = null;
  }
  document.addEventListener('pointermove', event => {
    if (!enabled() || motion.matches || !pointer.matches) return;
    const target = event.target.closest('.liquid-glass');
    if (target !== lightTarget) { clearLight(); lightTarget = target; }
    if (!target) return;
    lightPoint = {x: event.clientX, y: event.clientY};
    if (lightFrame) return;
    lightFrame = requestAnimationFrame(() => {
      lightFrame = 0;
      if (!lightTarget?.isConnected || !lightPoint) return;
      const rect = lightTarget.getBoundingClientRect();
      lightTarget.style.setProperty('--light-x', `${lightPoint.x - rect.left}px`);
      lightTarget.style.setProperty('--light-y', `${lightPoint.y - rect.top}px`);
    });
  }, {passive: true});
  document.documentElement.addEventListener('pointerleave', clearLight);
  window.addEventListener('blur', clearLight);
  window.addEventListener('resize', sync, {passive: true});
  accessibility.addEventListener('change', sync);
  motion.addEventListener('change', clearLight);
  // Observe only material visibility/preference changes, not every document mutation.
  const preferences = new MutationObserver(sync);
  preferences.observe(document.documentElement, {attributes: true, attributeFilter: ['data-glass']});
  document.addEventListener('DOMContentLoaded', sync, {once: true});
  window.OnstudyGlass = {sync, clearLight};
  sync();
})();
