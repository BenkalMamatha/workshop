import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
let supabase = null;

// Only initialize if proper keys are provided (prevent crashing if .env isn't fully set up)
if (supabaseUrl && supabaseKey && supabaseUrl !== 'your_supabase_project_url') {
    supabase = createClient(supabaseUrl, supabaseKey);
}

document.addEventListener('DOMContentLoaded', () => {
    // State & constants
    let hfApiKey = localStorage.getItem('hf_api_key') || '';
    let hfChatHistory = [];
    const HF_MODEL = 'openai/gpt-oss-120b';
    const HF_API_BASE = 'https://router.huggingface.co/v1/chat/completions';
    const FLUX_MODEL = 'black-forest-labs/FLUX.1-schnell';
    const FLUX_API_URL = `https://router.huggingface.co/hf-inference/models/${FLUX_MODEL}`;

    // Elements
    const apiKeyInput = document.getElementById('hf-api-key');
    const saveKeyBtn = document.getElementById('save-hf-key');
    const navItems = document.querySelectorAll('.nav-item');
    const viewContainers = document.querySelectorAll('.view-container');
    
    // HF Chat Elements
    const hfUserInput = document.getElementById('hf-user-input');
    const hfSendBtn = document.getElementById('hf-send-btn');
    const clearHfChatBtn = document.getElementById('clear-hf-chat');
    const hfMessagesContainer = document.getElementById('hf-messages');

    // Img Gen Elements
    const imgPrompt = document.getElementById('img-prompt');
    const imgSteps = document.getElementById('img-steps');
    const imgSeed = document.getElementById('img-seed');
    const imgGenerateBtn = document.getElementById('img-generate-btn');
    const imgOutput = document.getElementById('img-output');
    const imgActions = document.getElementById('img-actions');
    const imgDownload = document.getElementById('img-download');

    // On page load
    if (hfApiKey) {
        apiKeyInput.value = hfApiKey;
    }

    // Configure marked
    marked.setOptions({
        breaks: true,
        gfm: true
    });

    // Toast Container Setup
    const toastContainer = document.createElement('div');
    toastContainer.className = 'toast-container';
    document.body.appendChild(toastContainer);

    function showNotification(message, type) {
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        toastContainer.appendChild(toast);

        setTimeout(() => {
            toast.classList.add('fade-out');
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }

    // Sidebar navigation logic
    navItems.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetId = btn.getAttribute('data-target');
            
            navItems.forEach(item => item.classList.remove('active'));
            btn.classList.add('active');

            viewContainers.forEach(view => {
                if (view.id === targetId) {
                    view.classList.remove('hidden');
                    view.classList.add('active');
                } else {
                    view.classList.add('hidden');
                    view.classList.remove('active');
                }
            });
        });
    });

    // HF Key save
    saveKeyBtn.addEventListener('click', () => {
        const key = apiKeyInput.value.trim();
        hfApiKey = key;
        localStorage.setItem('hf_api_key', key);
        if (key) {
            showNotification('HF API Key saved successfully!', 'success');
        } else {
            showNotification('HF API Key cleared.', 'success');
        }
    });

    // GPT-OSS-120B Chat logic
    hfUserInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendHfMessage();
        }
    });

    hfUserInput.addEventListener('input', function() {
        this.style.height = 'auto';
        this.style.height = (this.scrollHeight) + 'px';
        if (this.value === '') {
            this.style.height = 'auto';
        }
    });

    hfSendBtn.addEventListener('click', sendHfMessage);

    clearHfChatBtn.addEventListener('click', () => {
        hfChatHistory = [];
        hfMessagesContainer.innerHTML = '';
        appendMessage('assistant', '🗑️ Chat cleared!');
    });

    function appendMessage(role, content) {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${role}`;
        
        const contentDiv = document.createElement('div');
        contentDiv.className = 'message-content';
        
        if (role === 'assistant') {
            contentDiv.innerHTML = marked.parse(content);
            // Highlight code blocks
            contentDiv.querySelectorAll('pre code').forEach((block) => {
                Prism.highlightElement(block);
            });
        } else {
            contentDiv.textContent = content; // For user, just raw text
        }
        
        messageDiv.appendChild(contentDiv);
        hfMessagesContainer.appendChild(messageDiv);
        hfMessagesContainer.scrollTop = hfMessagesContainer.scrollHeight;
    }

    async function sendHfMessage() {
        const text = hfUserInput.value.trim();
        if (!text) return;
        
        if (!hfApiKey) {
            showNotification('Please enter your HF API Token in settings.', 'error');
            return;
        }

        hfUserInput.value = '';
        hfUserInput.style.height = 'auto';

        appendMessage('user', text);
        hfChatHistory.push({ role: 'user', content: text });

        if (supabase) {
            supabase.from('chat_history').insert([{ role: 'user', content: text }]).then(({ error }) => {
                if (error) console.error("Supabase insert error (user):", error);
            });
        }

        // Show typing indicator
        const typingDiv = document.createElement('div');
        typingDiv.className = 'message assistant';
        typingDiv.id = 'typing-indicator-msg';
        typingDiv.innerHTML = `
            <div class="message-content">
                <div class="typing-indicator">
                    <span></span><span></span><span></span>
                </div>
            </div>
        `;
        hfMessagesContainer.appendChild(typingDiv);
        hfMessagesContainer.scrollTop = hfMessagesContainer.scrollHeight;

        try {
            const reply = await callHfApi(hfChatHistory);
            document.getElementById('typing-indicator-msg')?.remove();
            appendMessage('assistant', reply);
            hfChatHistory.push({ role: 'assistant', content: reply });

            if (supabase) {
                supabase.from('chat_history').insert([{ role: 'assistant', content: reply }]).then(({ error }) => {
                    if (error) console.error("Supabase insert error (assistant):", error);
                });
            }
        } catch (err) {
            document.getElementById('typing-indicator-msg')?.remove();
            showNotification(err.message, 'error');
            appendMessage('assistant', '❌ An error occurred: ' + err.message);
        }
    }

    async function callHfApi(history) {
        const systemPrompt = { role: 'system', content: 'You are GPT-OSS 120B, a highly intelligent and helpful AI assistant.' };
        const body = {
            model: HF_MODEL,
            messages: [systemPrompt, ...history],
            max_tokens: 2048,
            temperature: 0.7,
            stream: false
        };

        const res = await fetch(HF_API_BASE, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${hfApiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(body)
        });

        if (!res.ok) {
            let errorText = await res.text();
            try {
                const errJson = JSON.parse(errorText);
                errorText = errJson.error || errJson.message || errorText;
            } catch (e) {
                // Ignore parse error
            }
            throw new Error(`API Error: ${res.status} - ${errorText}`);
        }

        const data = await res.json();
        return data.choices[0].message.content;
    }

    // FLUX.1-schnell Image Generation logic
    imgGenerateBtn.addEventListener('click', generateImage);
    imgPrompt.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.ctrlKey) {
            e.preventDefault();
            generateImage();
        }
    });

    function setImgLoading(isLoading) {
        if (isLoading) {
            imgGenerateBtn.disabled = true;
            imgGenerateBtn.innerHTML = `
                <div class="btn-spinner"></div>
                <span>Generating...</span>
            `;
            imgOutput.innerHTML = `
                <div class="flux-loader">
                    <div class="flux-bar"></div>
                    <div class="flux-bar"></div>
                    <div class="flux-bar"></div>
                    <div class="flux-bar"></div>
                </div>
                <p style="margin-top: 1rem; color: var(--text-secondary)">Generating image...</p>
            `;
            imgActions.classList.add('hidden');
        } else {
            imgGenerateBtn.disabled = false;
            imgGenerateBtn.innerHTML = `
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                <span>Generate Image</span>
            `;
        }
    }

    async function generateImage() {
        const prompt = imgPrompt.value.trim();
        if (!prompt) {
            showNotification('Please enter a prompt first.', 'error');
            return;
        }
        if (!hfApiKey) {
            showNotification('Please enter your HF API Token in settings.', 'error');
            return;
        }

        const steps = imgSteps.value;
        const seed = imgSeed.value.trim();

        setImgLoading(true);
        imgOutput.className = 'img-output-placeholder'; // Switch back to placeholder style for loader

        const body = {
            inputs: prompt,
            parameters: { num_inference_steps: parseInt(steps) }
        };

        if (seed) {
            body.parameters.seed = parseInt(seed);
        }

        try {
            const res = await fetch(FLUX_API_URL, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${hfApiKey}`,
                    'Content-Type': 'application/json',
                    'Accept': 'image/png'
                },
                body: JSON.stringify(body)
            });

            if (!res.ok) {
                let errorMsg = await res.text();
                try {
                    const errObj = JSON.parse(errorMsg);
                    errorMsg = errObj.error || errObj.message || errorMsg;
                } catch(e) {}
                throw new Error(`Error: ${res.status} - ${errorMsg}`);
            }

            const blob = await res.blob();
            const objectUrl = URL.createObjectURL(blob);

            imgOutput.innerHTML = '';
            imgOutput.className = 'img-output-result';
            
            const imgEl = document.createElement('img');
            imgEl.className = 'generated-image';
            imgEl.src = objectUrl;
            imgOutput.appendChild(imgEl);

            // update download link
            imgDownload.href = objectUrl;
            imgDownload.download = `flux-${Date.now()}.png`;
            imgActions.classList.remove('hidden');

            showNotification('Image generated! 🎨', 'success');

        } catch (err) {
            imgOutput.innerHTML = `
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="1"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                <p style="color: #ef4444; text-align: center; max-width: 80%">${err.message}</p>
            `;
            showNotification(err.message, 'error');
        } finally {
            setImgLoading(false);
        }
    }
});
