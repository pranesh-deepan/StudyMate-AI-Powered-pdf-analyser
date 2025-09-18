// DOM Elements
const chatContainer = document.getElementById('chatContainer');
const chatForm = document.getElementById('chatForm');
const questionInput = document.getElementById('questionInput');
const sendButton = document.getElementById('sendButton');
const uploadTrigger = document.getElementById('uploadTrigger');
const uploadArea = document.getElementById('uploadArea');
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const uploadProgress = document.getElementById('uploadProgress');
const progressBarFill = document.getElementById('progressBarFill');
const uploadProgressText = document.getElementById('uploadProgressText');
const fileList = document.getElementById('fileList');
const fileListItems = document.getElementById('fileListItems');
const historyPanel = document.getElementById('historyPanel');
const historyList = document.getElementById('historyList');
const filesPanel = document.getElementById('filesPanel');
const uploadedFilesList = document.getElementById('uploadedFilesList');
const closeHistory = document.getElementById('closeHistory');
const closeFiles = document.getElementById('closeFiles');
const historyLink = document.getElementById('historyLink');
const filesLink = document.getElementById('filesLink');
const homeLink = document.getElementById('homeLink');

// State
let isProcessing = false;
let eventSource = null;

// Initialize the application
document.addEventListener('DOMContentLoaded', () => {
    // Load chat history and files
    loadChatHistory();
    loadUploadedFiles();
    
    // Setup event listeners
    setupEventListeners();
    
    // Check if we have any messages in the chat
    checkWelcomeMessage();
});

function setupEventListeners() {
    // Chat form submission
    chatForm.addEventListener('submit', handleChatSubmit);
    
    // Toggle upload area
    uploadTrigger.addEventListener('click', toggleUploadArea);
    
    // File input change
    fileInput.addEventListener('change', handleFileSelect);
    
    // Drag and drop events
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, preventDefaults, false);
    });
    
    ['dragenter', 'dragover'].forEach(eventName => {
        dropZone.addEventListener(eventName, highlight, false);
    });
    
    ['dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, unhighlight, false);
    });
    
    dropZone.addEventListener('drop', handleDrop, false);
    
    // Navigation
    homeLink?.addEventListener('click', (e) => {
        e.preventDefault();
        showMainChat();
    });
    
    historyLink?.addEventListener('click', (e) => {
        e.preventDefault();
        showHistoryPanel();
    });
    
    filesLink?.addEventListener('click', (e) => {
        e.preventDefault();
        showFilesPanel();
    });
    
    // Close panels
    closeHistory?.addEventListener('click', showMainChat);
    closeFiles?.addEventListener('click', showMainChat);
    
    // Enable/disable send button based on input
    questionInput?.addEventListener('input', () => {
        sendButton.disabled = !questionInput.value.trim();
    });
}

function preventDefaults(e) {
    e.preventDefault();
    e.stopPropagation();
}

function highlight() {
    dropZone.classList.add('dragover');
}

function unhighlight() {
    dropZone.classList.remove('dragover');
}

function handleDrop(e) {
    const dt = e.dataTransfer;
    const files = dt.files;
    handleFiles(files);
}

function toggleUploadArea() {
    uploadArea.classList.toggle('hidden');
    if (!uploadArea.classList.contains('hidden')) {
        questionInput.focus();
    }
}

function handleFileSelect(e) {
    const files = e.target.files;
    handleFiles(files);
}

async function handleFiles(files) {
    if (!files.length) return;
    
    // Filter for PDF files only
    const pdfFiles = Array.from(files).filter(file => file.type === 'application/pdf');
    
    if (pdfFiles.length === 0) {
        showToast('Please upload PDF files only', 'error');
        return;
    }
    
    // Show upload progress
    uploadProgress.classList.remove('hidden');
    fileList.classList.add('hidden');
    
    // Process each file
    for (let i = 0; i < pdfFiles.length; i++) {
        const file = pdfFiles[i];
        await uploadFile(file, i, pdfFiles.length);
    }
    
    // Hide upload progress after a short delay
    setTimeout(() => {
        uploadProgress.classList.add('hidden');
        loadUploadedFiles();
    }, 1000);
    
    // Reset file input
    fileInput.value = '';
}

async function uploadFile(file, index, total) {
    const formData = new FormData();
    formData.append('files[]', file);
    
    try {
        const response = await fetch('/api/upload', {
            method: 'POST',
            body: formData,
            // You can add progress tracking here if needed
        });
        
        const data = await response.json();
        
        if (data.results && data.results[index]) {
            const result = data.results[index];
            if (result.status === 'success') {
                // Update progress
                const progress = Math.round(((index + 1) / total) * 100);
                updateUploadProgress(progress, `Uploading ${index + 1} of ${total}...`);
                
                if (index === total - 1) {
                    showToast(`${total} file(s) uploaded successfully`, 'success');
                    // Hide welcome message if it's the first upload
                    hideWelcomeMessage();
                }
            } else {
                showToast(`Error uploading ${file.name}: ${result.error}`, 'error');
            }
        }
    } catch (error) {
        console.error('Error uploading file:', error);
        showToast(`Error uploading ${file.name}`, 'error');
    }
}

function updateUploadProgress(percent, text) {
    progressBarFill.style.width = `${percent}%`;
    uploadProgressText.textContent = text || `${percent}%`;
}

async function handleChatSubmit(e) {
    e.preventDefault();
    
    const question = questionInput.value.trim();
    if (!question || isProcessing) return;
    
    // Add user message to chat
    addMessage('user', question);
    
    // Clear input
    questionInput.value = '';
    sendButton.disabled = true;
    
    // Show typing indicator
    const typingId = showTypingIndicator();
    isProcessing = true;
    
    try {
        // Start streaming the response
        await streamResponse(question, typingId);
    } catch (error) {
        console.error('Error:', error);
        showToast('An error occurred while processing your request', 'error');
        removeTypingIndicator(typingId);
    } finally {
        isProcessing = false;
    }
}

async function streamResponse(question, typingId) {
    // Close any existing event source
    if (eventSource) {
        eventSource.close();
    }
    
    // Create a new EventSource for streaming
    const url = new URL('/api/chat', window.location.origin);
    url.searchParams.append('question', question);
    
    let fullResponse = '';
    
    eventSource = new EventSource(url);
    
    return new Promise((resolve, reject) => {
        eventSource.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                
                if (data.chunk) {
                    // Append the chunk to the full response
                    fullResponse += data.chunk;
                    
                    // Update the message with the latest content
                    updateMessage(typingId, 'assistant', fullResponse);
                }
                
                if (data.done) {
                    // Close the event source when done
                    eventSource.close();
                    eventSource = null;
                    
                    // Remove typing indicator and show the final message
                    removeTypingIndicator(typingId);
                    addMessage('assistant', fullResponse);
                    
                    // Reload chat history to include the new message
                    loadChatHistory();
                    
                    resolve();
                }
            } catch (error) {
                console.error('Error parsing SSE data:', error);
                reject(error);
            }
        };
        
        eventSource.onerror = (error) => {
            console.error('EventSource error:', error);
            eventSource.close();
            eventSource = null;
            removeTypingIndicator(typingId);
            reject(error);
        };
    });
}

function addMessage(role, content) {
    // Hide welcome message when first message is added
    hideWelcomeMessage();
    
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${role}-message`;
    messageDiv.innerHTML = `<div class="message-content">${formatMessageContent(content)}</div>`;
    
    chatContainer.appendChild(messageDiv);
    scrollToBottom();
    
    return messageDiv;
}

function updateMessage(id, role, content) {
    const messageDiv = document.getElementById(id);
    if (messageDiv) {
        messageDiv.querySelector('.message-content').innerHTML = formatMessageContent(content);
        scrollToBottom();
    }
    return messageDiv;
}

function formatMessageContent(content) {
    // Basic markdown formatting
    let formatted = content
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')  // Bold
        .replace(/\*(.*?)\*/g, '<em>$1</em>')                // Italic
        .replace(/`([^`]+)`/g, '<code>$1</code>')             // Inline code
        .replace(/\n/g, '<br>');                             // Line breaks
    
    // Convert URLs to links
    formatted = formatted.replace(
        /(https?:\/\/[^\s]+)/g, 
        '<a href="$1" target="_blank" rel="noopener noreferrer" class="text-blue-600 hover:underline">$1</a>'
    );
    
    return formatted;
}

function showTypingIndicator() {
    const typingId = 'typing-' + Date.now();
    const typingDiv = document.createElement('div');
    typingDiv.id = typingId;
    typingDiv.className = 'typing-indicator';
    typingDiv.innerHTML = `
        <div class="typing-dot"></div>
        <div class="typing-dot"></div>
        <div class="typing-dot"></div>
    `;
    
    chatContainer.appendChild(typingDiv);
    scrollToBottom();
    
    return typingId;
}

function removeTypingIndicator(id) {
    const typingElement = document.getElementById(id);
    if (typingElement) {
        typingElement.remove();
    }
}

function hideWelcomeMessage() {
    const welcomeMessage = document.getElementById('welcomeMessage');
    if (welcomeMessage) {
        welcomeMessage.style.display = 'none';
    }
}

function checkWelcomeMessage() {
    const welcomeMessage = document.getElementById('welcomeMessage');
    const messages = chatContainer.querySelectorAll('.message');
    
    if (messages.length > 0 && welcomeMessage) {
        welcomeMessage.style.display = 'none';
    }
}

function scrollToBottom() {
    chatContainer.scrollTop = chatContainer.scrollHeight;
}

async function loadChatHistory() {
    try {
        const response = await fetch('/api/history');
        const history = await response.json();
        
        if (!history || history.length === 0) {
            historyList.innerHTML = `
                <div class="text-center py-8 text-gray-400">
                    <i class="fas fa-history text-3xl mb-2"></i>
                    <p>No chat history yet</p>
                </div>
            `;
            return;
        }
        
        historyList.innerHTML = history.map(item => `
            <div class="bg-gray-50 rounded-lg p-4">
                <div class="flex justify-between items-center mb-2">
                    <span class="text-sm text-gray-500">${new Date(item.timestamp).toLocaleString()}</span>
                </div>
                <p class="font-medium mb-2">${escapeHtml(item.question)}</p>
                <p class="text-sm text-gray-600 line-clamp-2">${escapeHtml(item.response)}</p>
                ${item.sources && item.sources.length > 0 ? `
                    <div class="mt-2">
                        <span class="text-xs text-gray-500">Sources: ${item.sources.join(', ')}</span>
                    </div>
                ` : ''}
            </div>
        `).join('');
    } catch (error) {
        console.error('Error loading chat history:', error);
    }
}

async function loadUploadedFiles() {
    try {
        const response = await fetch('/api/files');
        const files = await response.json();
        
        if (!files || files.length === 0) {
            uploadedFilesList.innerHTML = `
                <div class="text-center py-8 text-gray-400">
                    <i class="fas fa-file-pdf text-3xl mb-2"></i>
                    <p>No files uploaded yet</p>
                </div>
            `;
            return;
        }
        
        uploadedFilesList.innerHTML = files.map(file => `
            <div class="file-item">
                <div class="flex items-center">
                    <i class="fas fa-file-pdf text-red-500 mr-3"></i>
                    <div>
                        <p class="text-sm font-medium truncate max-w-xs">${escapeHtml(file.name)}</p>
                        <p class="text-xs text-gray-500">${formatFileSize(file.size)} • ${new Date(file.uploaded * 1000).toLocaleDateString()}</p>
                    </div>
                </div>
                <div class="file-actions">
                    <a href="/uploads/${encodeURIComponent(file.name)}" 
                       target="_blank" 
                       class="text-blue-600 hover:text-blue-800"
                       title="View">
                        <i class="fas fa-eye"></i>
                    </a>
                    <button class="text-red-500 hover:text-red-700"
                            onclick="deleteFile('${escapeHtml(file.name)}')"
                            title="Delete">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </div>
        `).join('');
    } catch (error) {
        console.error('Error loading uploaded files:', error);
    }
}

async function deleteFile(filename) {
    if (!confirm(`Are you sure you want to delete ${filename}?`)) {
        return;
    }
    
    try {
        const response = await fetch(`/api/files/${encodeURIComponent(filename)}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            showToast('File deleted successfully', 'success');
            loadUploadedFiles();
        } else {
            const error = await response.json();
            throw new Error(error.error || 'Failed to delete file');
        }
    } catch (error) {
        console.error('Error deleting file:', error);
        showToast(error.message || 'Failed to delete file', 'error');
    }
}

function showMainChat() {
    document.querySelectorAll('.panel').forEach(panel => panel.classList.add('hidden'));
    document.getElementById('chatContainer').closest('.panel').classList.remove('hidden');
}

function showHistoryPanel() {
    document.querySelectorAll('.panel').forEach(panel => panel.classList.add('hidden'));
    historyPanel.classList.remove('hidden');
    loadChatHistory();
}

function showFilesPanel() {
    document.querySelectorAll('.panel').forEach(panel => panel.classList.add('hidden'));
    filesPanel.classList.remove('hidden');
    loadUploadedFiles();
}

function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toastMessage');
    
    // Set message and style based on type
    toastMessage.textContent = message;
    
    // Reset classes
    toast.className = 'fixed bottom-4 right-4 px-6 py-3 rounded-lg shadow-lg transform translate-y-20 opacity-0 transition-all duration-300';
    
    // Add type-specific classes
    if (type === 'error') {
        toast.classList.add('bg-red-500', 'text-white');
    } else if (type === 'success') {
        toast.classList.add('bg-green-500', 'text-white');
    } else {
        toast.classList.add('bg-gray-800', 'text-white');
    }
    
    // Show toast
    setTimeout(() => {
        toast.classList.remove('translate-y-20', 'opacity-0');
        toast.classList.add('translate-y-0', 'opacity-100');
    }, 10);
    
    // Hide after delay
    setTimeout(() => {
        toast.classList.remove('translate-y-0', 'opacity-100');
        toast.classList.add('translate-y-20', 'opacity-0');
    }, 5000);
}

function hideToast() {
    const toast = document.getElementById('toast');
    toast.classList.remove('translate-y-0', 'opacity-100');
    toast.classList.add('translate-y-20', 'opacity-0');
}

// Utility functions
function escapeHtml(unsafe) {
    if (!unsafe) return '';
    return unsafe
        .toString()
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// Make functions available globally
window.deleteFile = deleteFile;
