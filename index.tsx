import { GoogleGenAI, Type } from "@google/genai";
import { helix } from "ldrs";
// Import Chart.js and its registration components
import { Chart, registerables } from 'chart.js';

// Register all Chart.js components to fix missing name errors
Chart.register(...registerables);

// Initialize UI components
if (typeof window !== 'undefined') {
  helix.register();
}

// State Management
const state = {
  currentTab: 'learn',
  selectedImage: null as string | null,
  isAnalyzing: false,
};

// --- DOM Elements ---
const splash = document.getElementById('splash');
const navBtns = document.querySelectorAll('.nav-btn');
const tabContents = document.querySelectorAll('.tab-content');
const startBtn = document.querySelector('[data-action="start-detect"]');
const fileInput = document.getElementById('file-input') as HTMLInputElement;
const dropZone = document.getElementById('drop-zone');
const previewImg = document.getElementById('preview-img') as HTMLImageElement;
const placeholder = document.getElementById('preview-placeholder');
const resetBtn = document.getElementById('reset-btn');
const analyzeBtn = document.getElementById('analyze-btn') as HTMLButtonElement;
const errorBox = document.getElementById('error-box');
const errorMsg = document.getElementById('error-msg');

// Result States
const stateEmpty = document.getElementById('state-empty');
const stateLoading = document.getElementById('state-loading');
const stateResult = document.getElementById('state-result');

// Result Content
const resSeverity = document.getElementById('res-severity');
const resItems = document.getElementById('res-items');
const resDesc = document.getElementById('res-desc');
const resRecs = document.getElementById('res-recs');

// --- Initialization ---
window.addEventListener('DOMContentLoaded', () => {
  // 1. Splash fade out
  setTimeout(() => {
    if (splash) {
      splash.style.opacity = '0';
      setTimeout(() => splash.classList.add('hidden'), 700);
    }
  }, 2000);

  // 2. Initial Tab
  switchTab('learn');

  // 3. Charts
  initCharts();
});

// --- Tab Logic ---
function switchTab(tabId: string) {
  state.currentTab = tabId;
  
  // Update Buttons
  navBtns.forEach(btn => {
    const b = btn as HTMLButtonElement;
    if (b.dataset.tab === tabId) {
      b.classList.add('bg-sky-100', 'text-sky-700', 'shadow-sm');
      b.classList.remove('text-gray-500', 'hover:bg-gray-50');
    } else {
      b.classList.remove('bg-sky-100', 'text-sky-700', 'shadow-sm');
      b.classList.add('text-gray-500', 'hover:bg-gray-50');
    }
  });

  // Update Sections
  tabContents.forEach(section => {
    section.classList.remove('active');
    if (section.id === `tab-${tabId}`) {
      section.classList.add('active');
    }
  });
}

navBtns.forEach(btn => btn.addEventListener('click', (e) => {
  const target = e.currentTarget as HTMLButtonElement;
  if (target.dataset.tab) switchTab(target.dataset.tab);
}));

startBtn?.addEventListener('click', () => switchTab('detect'));

// --- Detection & File Handling Logic ---

/**
 * Robust File Handler
 * Processes image files from any source (input or drag/drop)
 */
function handleFile(file: File | undefined) {
  if (!file) return;

  // Basic validation
  if (!file.type.startsWith('image/')) {
    showError("Please upload a valid image file (JPG, PNG, etc.)");
    return;
  }

  if (file.size > 10 * 1024 * 1024) {
    showError("File is too large. Maximum size is 10MB.");
    return;
  }

  const reader = new FileReader();
  reader.onload = (event) => {
    const result = event.target?.result as string;
    state.selectedImage = result;
    showPreview(result);
  };
  reader.onerror = () => {
    showError("Failed to read file. Please try again.");
  };
  reader.readAsDataURL(file);
}

function showError(message: string) {
  if (errorBox && errorMsg) {
    errorMsg.textContent = message;
    errorBox.classList.remove('hidden');
  }
}

// Click to upload
dropZone?.addEventListener('click', () => fileInput?.click());

fileInput?.addEventListener('change', (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  handleFile(file);
});

// Drag and Drop implementation with robust visual feedback
if (dropZone) {
  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
    }, false);
  });

  // Highlight drop zone when item is dragged over it
  ['dragenter', 'dragover'].forEach(eventName => {
    dropZone.addEventListener(eventName, () => {
      dropZone.classList.add('border-sky-500', 'bg-sky-100/50', 'ring-4', 'ring-sky-100');
      dropZone.classList.remove('border-gray-300', 'hover:bg-sky-50/50');
    }, false);
  });

  // Remove highlight when item is dragged away or dropped
  ['dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, () => {
      dropZone.classList.remove('border-sky-500', 'bg-sky-100/50', 'ring-4', 'ring-sky-100');
      dropZone.classList.add('border-gray-300', 'hover:bg-sky-50/50');
    }, false);
  });

  // Handle dropped files
  dropZone.addEventListener('drop', (e: DragEvent) => {
    const dt = e.dataTransfer;
    const file = dt?.files[0];
    handleFile(file);
  }, false);
}

function showPreview(src: string) {
  if (previewImg && placeholder && resetBtn && analyzeBtn && errorBox) {
    previewImg.src = src;
    previewImg.classList.remove('hidden');
    placeholder.classList.add('hidden');
    resetBtn.classList.remove('hidden');
    analyzeBtn.disabled = false;
    errorBox.classList.add('hidden'); // Clear previous errors on new valid selection
  }
}

resetBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  resetDetection();
});

function resetDetection() {
  state.selectedImage = null;
  if (fileInput) fileInput.value = '';
  if (previewImg && placeholder && resetBtn && analyzeBtn && errorBox) {
    previewImg.classList.add('hidden');
    placeholder.classList.remove('hidden');
    resetBtn.classList.add('hidden');
    analyzeBtn.disabled = true;
    errorBox.classList.add('hidden');
  }
  updateResultState('empty');
}

function updateResultState(stateName: 'empty' | 'loading' | 'result') {
  stateEmpty?.classList.toggle('hidden', stateName !== 'empty');
  stateLoading?.classList.toggle('hidden', stateName !== 'loading');
  stateResult?.classList.toggle('hidden', stateName !== 'result');
}

analyzeBtn?.addEventListener('click', runAnalysis);

async function runAnalysis() {
  if (!state.selectedImage) return;

  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  updateResultState('loading');
  analyzeBtn.disabled = true;
  errorBox?.classList.add('hidden');

  try {
    const base64Data = state.selectedImage.split(',')[1];
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: {
        parts: [
          { inlineData: { mimeType: 'image/jpeg', data: base64Data } },
          { text: "Analyze this image for marine pollution. Return JSON with detectedItems (string[]), severity (low/medium/high), description (string), and recommendations (string[])." }
        ]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedItems: { type: Type.ARRAY, items: { type: Type.STRING } },
            severity: { type: Type.STRING },
            description: { type: Type.STRING },
            recommendations: { type: Type.ARRAY, items: { type: Type.STRING } }
          },
          required: ["detectedItems", "severity", "description", "recommendations"]
        }
      }
    });

    const result = JSON.parse(response.text || '{}');
    displayResult(result);
    updateResultState('result');
  } catch (err: any) {
    console.error(err);
    showError("AI Analysis failed. Please try a different image.");
    updateResultState('empty');
  } finally {
    analyzeBtn.disabled = false;
  }
}

function displayResult(data: any) {
  if (!resSeverity || !resItems || !resDesc || !resRecs) return;

  // Severity
  resSeverity.textContent = `${data.severity} Severity`;
  resSeverity.className = `px-2 py-1 rounded text-[10px] font-black uppercase ${
    data.severity === 'high' ? 'bg-rose-100 text-rose-700' :
    data.severity === 'medium' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'
  }`;

  // Items
  resItems.innerHTML = data.detectedItems.map((item: string) => `
    <span class="bg-sky-50 text-sky-700 px-3 py-1 rounded-full text-xs font-semibold border border-sky-100">
      #${item.replace(/\s+/g, '')}
    </span>
  `).join('');

  // Description
  resDesc.textContent = data.description;

  // Recommendations
  resRecs.innerHTML = data.recommendations.map((rec: string) => `
    <li class="text-xs text-gray-600 flex items-start gap-2 bg-gray-50 p-3 rounded-lg">
      <span class="text-sky-500 font-bold">✓</span>
      ${rec}
    </li>
  `).join('');
}

// --- Chart.js Visualization ---
function initCharts() {
  const barCtx = document.getElementById('barChart') as HTMLCanvasElement;
  const pieCtx = document.getElementById('pieChart') as HTMLCanvasElement;

  if (barCtx) {
    new Chart(barCtx, {
      type: 'bar',
      data: {
        labels: ['1950', '1970', '1990', '2010', '2020', '2040 (Est)'],
        datasets: [{
          label: 'Global Plastic Production',
          data: [2, 35, 120, 310, 460, 800],
          backgroundColor: '#0ea5e9',
          borderRadius: 4,
        }]
      },
      options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, grid: { display: false }, ticks: { font: { size: 10 } } },
          x: { grid: { display: false }, ticks: { font: { size: 10 } } }
        }
      }
    });
  }

  if (pieCtx) {
    new Chart(pieCtx, {
      type: 'doughnut',
      data: {
        labels: ['PE', 'PP', 'PVC', 'PET', 'Other'],
        datasets: [{
          data: [34, 19, 16, 7, 24],
          backgroundColor: ['#0ea5e9', '#0284c7', '#0369a1', '#075985', '#0c4a6e'],
          borderWidth: 0,
        }]
      },
      options: {
        responsive: true,
        cutout: '60%',
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } }
        }
      }
    });
  }
}
