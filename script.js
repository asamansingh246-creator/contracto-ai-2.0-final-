// script.js

document.addEventListener('DOMContentLoaded', () => {

    // --- Configuration ---
    const API_ENDPOINT_ANALYZE = 'http://127.0.0.1:8000/analyze-text/';
    const API_ENDPOINT_QA = 'http://127.0.0.1:8000/ask-question/';

    // --- DOM Element References ---
    const qaSection = document.getElementById('qa-section');
    const fileUploadInput = document.getElementById('file-upload');
    const textInput = document.getElementById('text-input');
    const analyzeButton = document.getElementById('analyze-button');
    const solutionButton = document.getElementById('solution-button');
    const fileNameDisplay = document.getElementById('file-name-display');
    const loader = document.getElementById('loader');
    const analysisOutput = document.getElementById('analysis-output');
    const fileUploadLabel = document.getElementById('file-upload-label');
    const solutionActions = document.getElementById('solution-actions');
    const downloadPdfButton = document.getElementById('download-pdf-button');
    const sharePdfButton = document.getElementById('share-pdf-button');
    const lawyerInfo = document.getElementById('lawyer-info');
    const disclaimerMessage = document.getElementById('disclaimer-message');
    const chatHistory = document.getElementById('chat-history');
    const qaInput = document.getElementById('qa-input');
    const askButton = document.getElementById('ask-button');
    
    // --- Application State ---
    let documentText = null;
    let analysisCache = null;

    // --- Initialize PDF.js worker ---
    const pdfjsLib = window['pdfjs-dist/build/pdf'];
    if (pdfjsLib) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.9.359/pdf.worker.min.js`;
    }

    // --- Event Listeners ---
    fileUploadInput.addEventListener('change', (event) => handleFileSelection(event.target.files[0]));
    textInput.addEventListener('input', (event) => handleTextPasting(event.target.value));
    analyzeButton.addEventListener('click', () => handleAnalysis('risks'));
    solutionButton.addEventListener('click', () => handleAnalysis('solutions'));
    downloadPdfButton.addEventListener('click', handlePdfExport);
    sharePdfButton.addEventListener('click', handlePdfShare);
    askButton.addEventListener('click', handleQuestion);
    qaInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleQuestion();
        }
    });

    // --- Drag and Drop Handlers ---
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        fileUploadLabel.addEventListener(eventName, preventDefaults, false);
        document.body.addEventListener(eventName, preventDefaults, false);
    });
    fileUploadLabel.addEventListener('dragenter', () => fileUploadLabel.classList.add('drag-over'), false);
    fileUploadLabel.addEventListener('dragleave', () => fileUploadLabel.classList.remove('drag-over'), false);
    fileUploadLabel.addEventListener('drop', handleDrop, false);

    function preventDefaults(e) {
        e.preventDefault();
        e.stopPropagation();
    }

    function handleDrop(e) {
        fileUploadLabel.classList.remove('drag-over');
        const file = e.dataTransfer.files[0];
        if (file && (file.type === 'application/pdf' || file.type === 'text/plain')) {
            handleFileSelection(file);
        } else {
            displayError("Please drop a valid PDF or TXT file.");
        }
    }

    // --- Core Functions ---
    async function handleFileSelection(file) {
        if (!file) return;
        textInput.value = '';
        analysisCache = null;
        clearResults();
        fileNameDisplay.textContent = `Loading "${file.name}"...`;
        try {
            if (file.type === 'application/pdf') {
                documentText = await readPdf(file);
            } else {
                documentText = await file.text();
            }
            fileNameDisplay.textContent = `File ready: ${file.name}`;
            updateButtonState();
        } catch (error) {
            displayError("Failed to read the file.");
            resetState();
        }
    }

    function handleTextPasting(text) {
        fileUploadInput.value = '';
        analysisCache = null;
        clearResults();
        documentText = text.trim();
        if (documentText) {
            fileNameDisplay.textContent = 'Text content ready for analysis';
        } else {
            fileNameDisplay.textContent = 'or drag and drop (.pdf, .txt)';
        }
        updateButtonState();
    }

    async function handleAnalysis(mode) {
        if (!documentText) return;
        setLoading(true);
        clearResults();
        try {
            if (!analysisCache) {
                const response = await fetch(API_ENDPOINT_ANALYZE, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ text: documentText }),
                });
                const data = await response.json();
                if (!response.ok) {
                    throw new Error(data.detail || 'An unknown error occurred.');
                }
                analysisCache = data;
            }
            if (mode === 'risks') {
                displayRiskResults(analysisCache);
            } else if (mode === 'solutions') {
                displaySolutions(analysisCache);
            }
        } catch (error) {
            console.error("Analysis failed:", error);
            displayError(error.message);
        } finally {
            setLoading(false);
        }
    }

    async function handleQuestion() {
        const question = qaInput.value.trim();
        if (!question) return;
        appendMessage(question, 'user');
        qaInput.value = '';
        askButton.disabled = true;
        appendMessage('...', 'ai', true);
        try {
            const response = await fetch(API_ENDPOINT_QA, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ question }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.detail);
            updateLastMessage(data.answer);
        } catch (error) {
            updateLastMessage(`Sorry, I encountered an error: ${error.message}`);
        } finally {
            askButton.disabled = false;
        }
    }

    // --- PDF Export Functions ---
    function generatePdfBlob() {
        if (!analysisCache || !analysisCache.corrected_contract) {
            displayError("No solution text available to generate PDF.");
            return null;
        }
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ unit: 'pt', format: 'a4' });
        const textToExport = analysisCache.corrected_contract;
        const margin = 40;
        const usableWidth = doc.internal.pageSize.getWidth() - (margin * 2);
        doc.setFontSize(11);
        const lines = doc.splitTextToSize(textToExport, usableWidth);
        doc.text(lines, margin, margin);
        return doc.output('blob');
    }

    function handlePdfExport() {
        const pdfBlob = generatePdfBlob();
        if (!pdfBlob) return;
        const url = URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'Corrected_Contract.pdf';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    async function handlePdfShare() {
        const pdfBlob = generatePdfBlob();
        if (!pdfBlob) return;
        const pdfFile = new File([pdfBlob], 'Corrected_Contract.pdf', { type: 'application/pdf' });
        if (navigator.share && navigator.canShare({ files: [pdfFile] })) {
            try {
                await navigator.share({
                    files: [pdfFile],
                    title: 'Corrected Legal Document',
                    text: 'Here is the corrected contract generated by CONTRACTO AI.'
                });
            } catch (error) {
                console.warn('Sharing failed:', error);
            }
        } else {
            displayError("Direct sharing is not supported on this browser. Please download the PDF to share it manually.");
        }
    }

    // --- Helper & UI Functions ---
    function clearResults() {
        analysisOutput.innerHTML = '';
        solutionActions.classList.add('hidden');
        lawyerInfo.classList.add('hidden');
        qaSection.classList.add('hidden');
        disclaimerMessage.classList.add('hidden');
    }

    function resetState() {
        documentText = null;
        analysisCache = null;
        fileUploadInput.value = '';
        textInput.value = '';
        fileNameDisplay.textContent = 'or drag and drop (.pdf, .txt)';
        clearResults();
        updateButtonState();
    }

    function updateButtonState() {
        const hasInput = !!documentText;
        analyzeButton.disabled = !hasInput;
        solutionButton.disabled = !hasInput;
    }

    function setLoading(isLoading) {
        if (isLoading) {
            loader.classList.remove('hidden');
            loader.classList.add('flex');
            analyzeButton.disabled = true;
            solutionButton.disabled = true;
        } else {
            loader.classList.add('hidden');
            loader.classList.remove('flex');
            updateButtonState();
        }
    }

    async function readPdf(file) {
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        let fullText = '';
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const textContent = await page.getTextContent();
            fullText += textContent.items.map(item => item.str).join(' ') + '\n';
        }
        return fullText;
    }

    function displayRiskResults(data) {
        clearResults();
        disclaimerMessage.classList.remove('hidden');
        if (!data || !data.risks || data.risks.length === 0) {
            displayError("No specific risks were identified in the document.");
            return;
        }
        const summaryCard = document.createElement('div');
        summaryCard.className = 'bg-gray-50 p-4 rounded-lg mb-4';
        summaryCard.innerHTML = `
            <h2 class="text-xl font-semibold text-gray-800">Risk Analysis Complete</h2>
            <p class="text-gray-600 mt-1">${escapeHtml(data.analysis_summary)}</p>
        `;
        analysisOutput.appendChild(summaryCard);
        data.risks.forEach(item => {
            const riskCard = document.createElement('div');
            const riskColorClass = getRiskColorClass(item.risk_level);
            const badgeColorClass = getRiskBadgeColor(item.risk_level);
            riskCard.className = `risk-card bg-white p-5 rounded-lg border-l-4 ${riskColorClass} mb-4 shadow-sm`;
            riskCard.innerHTML = `
                <div class="flex justify-between items-start">
                    <h3 class="font-semibold text-lg text-gray-800">${escapeHtml(item.clause_text)}</h3>
                    <span class="text-sm font-bold px-3 py-1 rounded-full ${badgeColorClass}">${escapeHtml(item.risk_level)} Risk</span>
                </div>
                <p class="text-gray-600 mt-2">${escapeHtml(item.risk_explanation)}</p>
            `;
            analysisOutput.appendChild(riskCard);
        });
        lawyerInfo.classList.remove('hidden');
    }
    
    function displaySolutions(data) {
        clearResults();
        disclaimerMessage.classList.remove('hidden');
        if (!data || !data.corrected_contract) {
            displayError("No solutions were generated for this document.");
            return;
        }
        const summaryCard = document.createElement('div');
        summaryCard.className = 'bg-gray-50 p-4 rounded-lg mb-4';
        summaryCard.innerHTML = `
            <h2 class="text-xl font-semibold text-gray-800">Solutions & Corrected Version</h2>
            <p class="text-gray-600 mt-1">${escapeHtml(data.solution_summary)}</p>
        `;
        analysisOutput.appendChild(summaryCard);
        const contractWrapper = document.createElement('div');
        contractWrapper.className = 'corrected-contract-wrapper';
        contractWrapper.textContent = data.corrected_contract;
        analysisOutput.appendChild(contractWrapper);
        solutionActions.classList.remove('hidden');
        lawyerInfo.classList.remove('hidden');
        qaSection.classList.remove('hidden');
    }
    
    function appendMessage(text, sender, isTyping = false) {
        const messageDiv = document.createElement('div');
        messageDiv.className = `${sender}-message`;
        const p = document.createElement('p');
        p.textContent = text;
        messageDiv.appendChild(p);
        if (isTyping) {
            messageDiv.id = 'typing-indicator';
        }
        chatHistory.appendChild(messageDiv);
        chatHistory.scrollTop = chatHistory.scrollHeight;
    }

    function updateLastMessage(text) {
        const typingIndicator = document.getElementById('typing-indicator');
        if (typingIndicator) {
            typingIndicator.firstChild.textContent = text;
            typingIndicator.id = '';
        }
    }
    
    function displayError(message) {
        clearResults();
        analysisOutput.innerHTML = `
            <div class="bg-red-50 border-l-4 border-red-500 text-red-700 p-4 rounded-lg">
                <p class="font-bold">An Error Occurred</p>
                <p>${escapeHtml(message)}</p>
            </div>
        `;
    }

    function getRiskColorClass(riskLevel) {
        const level = (riskLevel || '').toLowerCase();
        if (level === 'high') return 'risk-high';
        if (level === 'medium') return 'risk-medium';
        return 'risk-low';
    }

    function getRiskBadgeColor(riskLevel) {
        const level = (riskLevel || '').toLowerCase();
        if (level === 'high') return 'bg-red-100 text-red-800';
        if (level === 'medium') return 'bg-amber-100 text-amber-800';
        return 'bg-green-100 text-green-800';
    }
    
    function escapeHtml(unsafe) {
        if (!unsafe) return '';
        return unsafe
             .replace(/&/g, "&amp;")
             .replace(/</g, "&lt;")
             .replace(/>/g, "&gt;")
             .replace(/"/g, "&quot;")
             .replace(/'/g, "&#039;");
    }
});