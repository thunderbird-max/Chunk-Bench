import { SAMPLES } from './samples.js';
import { splitDocument, computeTelemetry, estimateTokens } from './splitters.js';
import { generateExport } from './exporter.js';
import { parseLocalFile } from './file-parser.js';

const THEME_STORAGE_KEY = 'chunk-bench-theme';

const ENGINE_LABELS = {
  fixed: 'Fixed-Size',
  recursive: 'Recursive',
  sentence: 'Sentence',
  heading: 'Heading-Aware',
};

const SAMPLE_LABELS = {
  'tech-spec': 'Tech Spec',
  'policy-legal': 'Policy / Legal',
  'research-paper': 'Research Paper',
};

const UNIT_LIMITS = {
  tokens: { min: 32, max: 2048, step: 16, overlapMax: 512, overlapStep: 8, defaultSize: 256, defaultOverlap: 32 },
  chars: { min: 64, max: 8192, step: 32, overlapMax: 2048, overlapStep: 16, defaultSize: 1024, defaultOverlap: 128 },
};

const DEFAULT_STATE = {
  mode: 'single',
  inputTab: 'samples',
  sampleId: SAMPLES[0]?.id ?? '',
  pastedText: '',
  uploadedText: '',
  uploadedFilename: '',
  engineA: 'recursive',
  engineB: 'fixed',
  unit: 'tokens',
  chunkSize: 256,
  overlap: 32,
  chunkSizeB: 512,
  overlapB: 64,
  exportTab: 'js',
};

const state = { ...DEFAULT_STATE };

const dom = {
  appFrame: document.querySelector('.app-frame'),
  mobileRailToggle: document.getElementById('mobile-rail-toggle'),
  railBackdrop: document.getElementById('rail-backdrop'),
  controlRail: document.getElementById('control-rail'),
  themeToggle: document.getElementById('theme-toggle'),
  exportBtn: document.getElementById('export-btn'),

  modeButtons: Array.from(document.querySelectorAll('[data-mode]')),
  inputTabButtons: Array.from(document.querySelectorAll('[data-input-tab]')),
  panelSamples: document.getElementById('panel-samples'),
  panelPaste: document.getElementById('panel-paste'),
  panelUpload: document.getElementById('panel-upload'),

  sourceTokenCount: document.getElementById('source-token-count'),
  sampleList: document.getElementById('sample-list'),
  pasteInput: document.getElementById('paste-input'),
  pasteCharCount: document.getElementById('paste-char-count'),
  uploadDropzone: document.getElementById('upload-dropzone'),
  fileInput: document.getElementById('file-input'),
  uploadStatus: document.getElementById('upload-status'),

  strategyABadge: document.getElementById('strategy-a-badge'),
  strategyBSection: document.getElementById('strategy-b-section'),
  engineAButtons: Array.from(document.querySelectorAll('[data-engine]')),
  engineBButtons: Array.from(document.querySelectorAll('[data-engine-b]')),

  unitButtons: Array.from(document.querySelectorAll('[data-unit]')),
  chunkSizeSlider: document.getElementById('chunk-size-slider'),
  chunkSizeValue: document.getElementById('chunk-size-value'),
  chunkOverlapSlider: document.getElementById('chunk-overlap-slider'),
  chunkOverlapValue: document.getElementById('chunk-overlap-value'),
  chunkSizeSliderB: document.getElementById('chunk-size-slider-b'),
  chunkSizeValueB: document.getElementById('chunk-size-value-b'),
  chunkOverlapSliderB: document.getElementById('chunk-overlap-slider-b'),
  chunkOverlapValueB: document.getElementById('chunk-overlap-value-b'),

  metricTotalChunks: document.getElementById('metric-total-chunks'),
  metricAvgLabel: document.getElementById('metric-avg-label'),
  metricAvgTokens: document.getElementById('metric-avg-tokens'),
  metricMinMax: document.getElementById('metric-min-max'),
  metricOverlapOverhead: document.getElementById('metric-overlap-overhead'),

  activeFilename: document.getElementById('active-filename'),
  copyJsonBtn: document.getElementById('copy-json-btn'),
  copyJsonLabel: document.getElementById('copy-json-label'),

  singleCanvas: document.getElementById('single-canvas'),
  chunkList: document.getElementById('chunk-list'),
  compareCanvas: document.getElementById('compare-canvas'),
  compareTitleA: document.getElementById('compare-title-a'),
  compareMetaA: document.getElementById('compare-meta-a'),
  compareListA: document.getElementById('compare-list-a'),
  compareTitleB: document.getElementById('compare-title-b'),
  compareMetaB: document.getElementById('compare-meta-b'),
  compareListB: document.getElementById('compare-list-b'),

  exportModal: document.getElementById('export-modal'),
  exportBackdrop: document.getElementById('export-backdrop'),
  exportCloseBtn: document.getElementById('export-close-btn'),
  exportTabButtons: Array.from(document.querySelectorAll('[data-export-tab]')),
  exportCodePreview: document.getElementById('export-code-preview'),
  exportSizeReadout: document.getElementById('export-size-readout'),
  exportDownloadBtn: document.getElementById('export-download-btn'),
  exportCopyBtn: document.getElementById('export-copy-btn'),
};

let lastChunksA = [];
let copyJsonTimer = null;
let copyExportTimer = null;

function getActiveSource() {
  if (state.inputTab === 'paste') {
    return { filename: 'pasted_document.txt', text: state.pastedText };
  }
  if (state.inputTab === 'upload') {
    return {
      filename: state.uploadedFilename || 'no_file_loaded.txt',
      text: state.uploadedText,
    };
  }
  const sample = SAMPLES.find((s) => s.id === state.sampleId) || SAMPLES[0];
  return {
    filename: sample ? sample.filename : 'sample.md',
    text: sample ? sample.content : '',
    description: sample ? sample.description : '',
  };
}

function unitSuffix() {
  return state.unit === 'chars' ? 'ch' : 'tok';
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function clampSliderPair(sizeKey, overlapKey) {
  const limits = UNIT_LIMITS[state.unit];
  state[sizeKey] = Math.max(limits.min, Math.min(limits.max, state[sizeKey]));
  const maxOverlap = Math.min(limits.overlapMax, state[sizeKey] - 1);
  state[overlapKey] = Math.max(0, Math.min(maxOverlap, state[overlapKey]));
}

function clampParameters() {
  clampSliderPair('chunkSize', 'overlap');
  clampSliderPair('chunkSizeB', 'overlapB');
}

function syncSliderPair(sizeSlider, overlapSlider, sizeValueEl, overlapValueEl, size, overlap) {
  const limits = UNIT_LIMITS[state.unit];
  sizeSlider.min = String(limits.min);
  sizeSlider.max = String(limits.max);
  sizeSlider.step = String(limits.step);
  sizeSlider.value = String(size);

  overlapSlider.min = '0';
  overlapSlider.max = String(Math.min(limits.overlapMax, size - 1));
  overlapSlider.step = String(limits.overlapStep);
  overlapSlider.value = String(overlap);

  const suffix = unitSuffix();
  sizeValueEl.textContent = `${size} ${suffix}`;
  overlapValueEl.textContent = `${overlap} ${suffix}`;
}

function syncSliders() {
  syncSliderPair(
    dom.chunkSizeSlider,
    dom.chunkOverlapSlider,
    dom.chunkSizeValue,
    dom.chunkOverlapValue,
    state.chunkSize,
    state.overlap
  );
  syncSliderPair(
    dom.chunkSizeSliderB,
    dom.chunkOverlapSliderB,
    dom.chunkSizeValueB,
    dom.chunkOverlapValueB,
    state.chunkSizeB,
    state.overlapB
  );
}

function renderChunkCards(container, chunks) {
  container.replaceChildren();

  if (chunks.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No chunks generated. Select a sample, paste text, or upload a file.';
    container.appendChild(empty);
    return;
  }

  const suffix = unitSuffix();
  const fragment = document.createDocumentFragment();

  for (const chunk of chunks) {
    const row = document.createElement('article');
    row.className = 'chunk-row';

    const gutter = document.createElement('div');
    gutter.className = 'chunk-gutter';

    const gutterTop = document.createElement('div');
    gutterTop.className = 'chunk-gutter-top';

    const indexEl = document.createElement('span');
    indexEl.className = 'chunk-index';
    indexEl.textContent = `#${String(chunk.index + 1).padStart(2, '0')}`;

    const metricEl = document.createElement('span');
    metricEl.className = 'chunk-metric';
    const sizeVal = state.unit === 'chars' ? chunk.charCount : chunk.estimatedTokens;
    metricEl.textContent = `${sizeVal} ${suffix}`;

    gutterTop.append(indexEl, metricEl);

    const offset = document.createElement('span');
    offset.className = 'chunk-offset';
    offset.textContent = `[${chunk.startOffset}..${chunk.endOffset}]`;

    gutter.append(gutterTop, offset);

    const content = document.createElement('div');
    content.className = 'chunk-content';

    if (chunk.overlapChars > 0) {
      const overlapLen = Math.min(chunk.overlapChars, chunk.text.length);
      const overlapPrefix = chunk.text.slice(0, overlapLen).trim();
      const remainingText = chunk.text.slice(overlapLen).replace(/^\n+/, '');

      const overlapBox = document.createElement('div');
      overlapBox.className = 'overlap-box';

      const overlapLabel = document.createElement('span');
      overlapLabel.className = 'overlap-box-label';
      const overlapVal = state.unit === 'chars' ? chunk.overlapChars : chunk.overlapTokens;
      overlapLabel.textContent = `OVERLAP \u00b7 ${overlapVal} ${suffix}`;

      const overlapText = document.createElement('pre');
      overlapText.className = 'overlap-box-text';
      overlapText.textContent = overlapPrefix;

      overlapBox.append(overlapLabel, overlapText);
      content.appendChild(overlapBox);

      if (remainingText.length > 0) {
        const body = document.createElement('pre');
        body.className = 'chunk-body';
        body.textContent = remainingText;
        content.appendChild(body);
      }
    } else {
      const body = document.createElement('pre');
      body.className = 'chunk-body';
      body.textContent = chunk.text;
      content.appendChild(body);
    }

    row.append(gutter, content);
    fragment.appendChild(row);
  }

  container.appendChild(fragment);
}

function render() {
  clampParameters();
  syncSliders();

  const source = getActiveSource();
  const sourceTok = estimateTokens(source.text);
  dom.sourceTokenCount.textContent = `${sourceTok.toLocaleString()} tok`;
  dom.activeFilename.textContent = source.filename;

  const isCompare = state.mode === 'compare';
  dom.strategyABadge.hidden = !isCompare;
  dom.strategyBSection.hidden = !isCompare;
  dom.singleCanvas.hidden = isCompare;
  dom.compareCanvas.hidden = !isCompare;

  const chunksA = splitDocument(source.text, {
    engine: state.engineA,
    unit: state.unit,
    chunkSize: state.chunkSize,
    overlap: state.overlap,
  });
  lastChunksA = chunksA;

  const telemetryA = computeTelemetry(chunksA, source.text, state.unit);
  dom.metricTotalChunks.textContent = String(telemetryA.totalChunks);
  dom.metricAvgLabel.textContent = state.unit === 'chars' ? 'Avg Chars' : 'Avg Tokens';
  dom.metricAvgTokens.textContent = String(telemetryA.avgUnitPerChunk);
  dom.metricMinMax.textContent = `${telemetryA.minChunkSize} / ${telemetryA.maxChunkSize}`;
  dom.metricOverlapOverhead.textContent = `${telemetryA.overlapRatio.toFixed(1)}%`;

  if (isCompare) {
    const chunksB = splitDocument(source.text, {
      engine: state.engineB,
      unit: state.unit,
      chunkSize: state.chunkSizeB,
      overlap: state.overlapB,
    });
    const telemetryB = computeTelemetry(chunksB, source.text, state.unit);

    const suffix = unitSuffix();
    dom.compareTitleA.textContent = `Strategy A: ${ENGINE_LABELS[state.engineA]} (${state.chunkSize} / ${state.overlap})`;
    dom.compareMetaA.textContent = `${telemetryA.totalChunks} chunks | avg ${telemetryA.avgUnitPerChunk} ${suffix} | ${telemetryA.minChunkSize}/${telemetryA.maxChunkSize} | ${telemetryA.overlapRatio.toFixed(1)}% overlap`;
    dom.compareTitleB.textContent = `Strategy B: ${ENGINE_LABELS[state.engineB]} (${state.chunkSizeB} / ${state.overlapB})`;
    dom.compareMetaB.textContent = `${telemetryB.totalChunks} chunks | avg ${telemetryB.avgUnitPerChunk} ${suffix} | ${telemetryB.minChunkSize}/${telemetryB.maxChunkSize} | ${telemetryB.overlapRatio.toFixed(1)}% overlap`;

    renderChunkCards(dom.compareListA, chunksA);
    renderChunkCards(dom.compareListB, chunksB);
  } else {
    renderChunkCards(dom.chunkList, chunksA);
  }

  if (!dom.exportModal.hidden) {
    renderExportPreview();
  }
}

function setSegmentedActive(buttons, attrName, activeValue) {
  for (const btn of buttons) {
    const isMatch = btn.dataset[attrName] === activeValue;
    btn.classList.toggle('is-active', isMatch);
    btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    btn.setAttribute('tabindex', isMatch ? '0' : '-1');
  }
}

function setEngineActive(buttons, attrName, activeValue) {
  for (const btn of buttons) {
    const isMatch = btn.dataset[attrName] === activeValue;
    btn.classList.toggle('is-active', isMatch);
    btn.setAttribute('aria-checked', isMatch ? 'true' : 'false');
    btn.setAttribute('tabindex', isMatch ? '0' : '-1');
  }
}

function setInputTab(tab) {
  state.inputTab = tab;
  setSegmentedActive(dom.inputTabButtons, 'inputTab', tab);
  dom.panelSamples.hidden = tab !== 'samples';
  dom.panelPaste.hidden = tab !== 'paste';
  dom.panelUpload.hidden = tab !== 'upload';
  render();
}

function setMode(mode) {
  state.mode = mode;
  setSegmentedActive(dom.modeButtons, 'mode', mode);
  render();
}

function setUnit(nextUnit) {
  if (nextUnit === state.unit) return;
  const factor = nextUnit === 'chars' ? 4 : 0.25;
  state.unit = nextUnit;
  state.chunkSize = Math.round(state.chunkSize * factor);
  state.overlap = Math.round(state.overlap * factor);
  state.chunkSizeB = Math.round(state.chunkSizeB * factor);
  state.overlapB = Math.round(state.overlapB * factor);
  setSegmentedActive(dom.unitButtons, 'unit', nextUnit);
  render();
}

function closeMobileDrawer() {
  const wasOpen = dom.controlRail.classList.contains('is-open');
  dom.controlRail.classList.remove('is-open');
  dom.railBackdrop.hidden = true;
  dom.mobileRailToggle.setAttribute('aria-expanded', 'false');
  if (wasOpen) {
    dom.mobileRailToggle.focus();
  }
}

function toggleMobileDrawer() {
  const isOpen = dom.controlRail.classList.toggle('is-open');
  dom.railBackdrop.hidden = !isOpen;
  dom.mobileRailToggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  if (isOpen) {
    const firstFocusable = dom.controlRail.querySelector(
      'button:not([disabled]):not([tabindex="-1"]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    if (firstFocusable) firstFocusable.focus();
  } else {
    dom.mobileRailToggle.focus();
  }
}

function toggleTheme() {
  const isDark = document.documentElement.classList.toggle('dark');
  try {
    localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

async function copyTextWithFeedback(text, button, defaultLabel, timerRefName) {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Copy Failed';
  }

  if (timerRefName === 'json') {
    clearTimeout(copyJsonTimer);
    copyJsonTimer = setTimeout(() => {
      button.textContent = defaultLabel;
    }, 1500);
  } else {
    clearTimeout(copyExportTimer);
    copyExportTimer = setTimeout(() => {
      button.textContent = defaultLabel;
    }, 1500);
  }
}

function getExportPayload() {
  return generateExport({
    format: state.exportTab,
    config: {
      engine: state.engineA,
      unit: state.unit,
      chunkSize: state.chunkSize,
      overlap: state.overlap,
    },
    chunks: lastChunksA,
  });
}

function renderExportPreview() {
  const code = getExportPayload();
  dom.exportCodePreview.textContent = code;
  const bytes = new Blob([code]).size;
  dom.exportSizeReadout.textContent = formatBytes(bytes);
}

function openExportModal() {
  setSegmentedActive(dom.exportTabButtons, 'exportTab', state.exportTab);
  renderExportPreview();
  if (dom.appFrame) dom.appFrame.inert = true;
  dom.exportModal.hidden = false;
  dom.exportCloseBtn.focus();
}

function closeExportModal() {
  if (dom.exportModal.hidden) return;
  dom.exportModal.hidden = true;
  if (dom.appFrame) dom.appFrame.inert = false;
  dom.exportBtn.focus();
}

function downloadExport() {
  const code = getExportPayload();
  const filenameMap = {
    js: 'chunk-bench-splitter.js',
    python: 'chunk_bench_splitter.py',
    json: 'chunks.json',
  };
  const mimeMap = {
    js: 'text/javascript;charset=utf-8',
    python: 'text/x-python;charset=utf-8',
    json: 'application/json;charset=utf-8',
  };

  const blob = new Blob([code], { type: mimeMap[state.exportTab] || 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filenameMap[state.exportTab] || 'export.txt';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function handleFileSelection(file) {
  if (!file) return;
  dom.uploadStatus.classList.remove('is-error');
  dom.uploadStatus.textContent = `Parsing ${file.name}...`;
  try {
    const result = await parseLocalFile(file);
    state.uploadedText = result.text;
    state.uploadedFilename = result.filename;
    dom.uploadStatus.textContent = `Loaded ${result.filename} (${formatBytes(result.size)})`;
    render();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to parse file.';
    dom.uploadStatus.classList.add('is-error');
    dom.uploadStatus.textContent = `Error: ${message}`;
  }
}

function populateSamples() {
  dom.sampleList.replaceChildren();
  for (const sample of SAMPLES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sample-btn';
    btn.dataset.sampleId = sample.id;
    const isActive = sample.id === state.sampleId;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
    btn.setAttribute('tabindex', isActive ? '0' : '-1');

    const nameEl = document.createElement('span');
    nameEl.className = 'sample-name';
    nameEl.textContent = SAMPLE_LABELS[sample.id] || sample.category;

    const sizeEl = document.createElement('span');
    sizeEl.className = 'mono-meta';
    const kb = (new Blob([sample.content]).size / 1024).toFixed(1);
    sizeEl.textContent = `${kb} KB`;

    btn.append(nameEl, sizeEl);
    btn.addEventListener('click', () => {
      state.sampleId = sample.id;
      for (const item of dom.sampleList.querySelectorAll('.sample-btn')) {
        const active = item.dataset.sampleId === sample.id;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-checked', active ? 'true' : 'false');
        item.setAttribute('tabindex', active ? '0' : '-1');
      }
      render();
    });

    dom.sampleList.appendChild(btn);
  }
}

function bindEvents() {
  dom.mobileRailToggle.addEventListener('click', toggleMobileDrawer);
  dom.railBackdrop.addEventListener('click', closeMobileDrawer);
  dom.themeToggle.addEventListener('click', toggleTheme);
  dom.exportBtn.addEventListener('click', openExportModal);

  for (const btn of dom.modeButtons) {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  }

  for (const btn of dom.inputTabButtons) {
    btn.addEventListener('click', () => setInputTab(btn.dataset.inputTab));
  }

  dom.pasteInput.addEventListener('input', () => {
    state.pastedText = dom.pasteInput.value;
    dom.pasteCharCount.textContent = `${state.pastedText.length.toLocaleString()} chars`;
    render();
  });

  dom.uploadDropzone.addEventListener('click', () => dom.fileInput.click());
  dom.uploadDropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      dom.fileInput.click();
    }
  });

  dom.uploadDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dom.uploadDropzone.classList.add('is-dragover');
  });

  dom.uploadDropzone.addEventListener('dragleave', () => {
    dom.uploadDropzone.classList.remove('is-dragover');
  });

  dom.uploadDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dom.uploadDropzone.classList.remove('is-dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      handleFileSelection(file);
    }
  });

  dom.fileInput.addEventListener('change', () => {
    const file = dom.fileInput.files?.[0];
    if (file) {
      handleFileSelection(file);
    }
    dom.fileInput.value = '';
  });

  for (const btn of dom.engineAButtons) {
    btn.addEventListener('click', () => {
      state.engineA = btn.dataset.engine;
      setEngineActive(dom.engineAButtons, 'engine', state.engineA);
      render();
    });
  }

  for (const btn of dom.engineBButtons) {
    btn.addEventListener('click', () => {
      state.engineB = btn.dataset.engineB;
      setEngineActive(dom.engineBButtons, 'engineB', state.engineB);
      render();
    });
  }

  for (const btn of dom.unitButtons) {
    btn.addEventListener('click', () => setUnit(btn.dataset.unit));
  }

  dom.chunkSizeSlider.addEventListener('input', () => {
    state.chunkSize = Number(dom.chunkSizeSlider.value);
    if (state.overlap >= state.chunkSize) {
      state.overlap = Math.max(0, state.chunkSize - 1);
    }
    render();
  });

  dom.chunkOverlapSlider.addEventListener('input', () => {
    state.overlap = Number(dom.chunkOverlapSlider.value);
    if (state.overlap >= state.chunkSize) {
      state.overlap = Math.max(0, state.chunkSize - 1);
    }
    render();
  });

  dom.chunkSizeSliderB.addEventListener('input', () => {
    state.chunkSizeB = Number(dom.chunkSizeSliderB.value);
    if (state.overlapB >= state.chunkSizeB) {
      state.overlapB = Math.max(0, state.chunkSizeB - 1);
    }
    render();
  });

  dom.chunkOverlapSliderB.addEventListener('input', () => {
    state.overlapB = Number(dom.chunkOverlapSliderB.value);
    if (state.overlapB >= state.chunkSizeB) {
      state.overlapB = Math.max(0, state.chunkSizeB - 1);
    }
    render();
  });

  dom.copyJsonBtn.addEventListener('click', () => {
    const json = generateExport({ format: 'json', chunks: lastChunksA });
    copyTextWithFeedback(json, dom.copyJsonLabel, 'Copy JSON', 'json');
  });

  dom.exportBackdrop.addEventListener('click', closeExportModal);
  dom.exportCloseBtn.addEventListener('click', closeExportModal);

  for (const btn of dom.exportTabButtons) {
    btn.addEventListener('click', () => {
      state.exportTab = btn.dataset.exportTab;
      setSegmentedActive(dom.exportTabButtons, 'exportTab', state.exportTab);
      renderExportPreview();
    });
  }

  dom.exportDownloadBtn.addEventListener('click', downloadExport);
  dom.exportCopyBtn.addEventListener('click', () => {
    copyTextWithFeedback(getExportPayload(), dom.exportCopyBtn, 'Copy Code', 'export');
  });

  dom.exportModal.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const dialog = dom.exportModal.querySelector('.modal-dialog');
    if (!dialog) return;
    const focusable = Array.from(
      dialog.querySelectorAll(
        'button:not([disabled]):not([tabindex="-1"]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => !el.hidden && el.offsetParent !== null);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first || !dialog.contains(document.activeElement)) {
        e.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last || !dialog.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    }
  });

  function bindRovingGroup(getItems) {
    const container = typeof getItems === 'function' ? dom.sampleList : getItems[0]?.parentElement;
    if (!container) return;
    container.addEventListener('keydown', (e) => {
      const items = typeof getItems === 'function' ? getItems() : getItems;
      if (!items.length) return;
      const currentIndex = items.indexOf(document.activeElement);
      if (currentIndex === -1) return;

      let nextIndex = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        nextIndex = (currentIndex + 1) % items.length;
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        nextIndex = (currentIndex - 1 + items.length) % items.length;
      } else if (e.key === 'Home') {
        nextIndex = 0;
      } else if (e.key === 'End') {
        nextIndex = items.length - 1;
      }

      if (nextIndex !== -1) {
        e.preventDefault();
        items[nextIndex].focus();
        items[nextIndex].click();
      }
    });
  }

  bindRovingGroup(dom.modeButtons);
  bindRovingGroup(dom.inputTabButtons);
  bindRovingGroup(dom.unitButtons);
  bindRovingGroup(dom.exportTabButtons);
  bindRovingGroup(dom.engineAButtons);
  bindRovingGroup(dom.engineBButtons);
  bindRovingGroup(() => Array.from(dom.sampleList.querySelectorAll('.sample-btn')));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!dom.exportModal.hidden) {
        closeExportModal();
      } else if (dom.controlRail.classList.contains('is-open')) {
        closeMobileDrawer();
      }
    }
  });
}

setSegmentedActive(dom.modeButtons, 'mode', state.mode);
setSegmentedActive(dom.inputTabButtons, 'inputTab', state.inputTab);
setSegmentedActive(dom.unitButtons, 'unit', state.unit);
setSegmentedActive(dom.exportTabButtons, 'exportTab', state.exportTab);
setEngineActive(dom.engineAButtons, 'engine', state.engineA);
setEngineActive(dom.engineBButtons, 'engineB', state.engineB);
populateSamples();
bindEvents();
render();
