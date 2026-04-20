document.addEventListener('DOMContentLoaded', () => {
    const chatForm = document.getElementById('chatForm');
    const userInput = document.getElementById('userInput');
    const messagesList = document.getElementById('messagesList');
    const chatViewport = document.getElementById('chatViewport');
    const welcomeScreen = document.querySelector('.welcome-screen');
    const typingIndicator = document.getElementById('typingIndicator');
    const sendBtn = document.getElementById('sendBtn');

    // Chat history for context (stored in memory)
    let chatHistory = [];

    // Auto-resize textarea
    userInput.addEventListener('input', function() {
        this.style.height = 'auto';
        this.style.height = (this.scrollHeight) + 'px';
    });

    // Handle Enter key (Shift+Enter for newline)
    userInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            chatForm.dispatchEvent(new Event('submit'));
        }
    });

    chatForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const message = userInput.value.trim();
        if (!message) return;

        // Clear input and reset height
        userInput.value = '';
        userInput.style.height = 'auto';
        
        // Hide welcome screen
        if (welcomeScreen) welcomeScreen.classList.add('hidden');

        // Add user message to UI
        addMessageToUI('user', message);
        
        // Update history
        chatHistory.push({ role: 'user', content: message });

        // Show typing indicator
        showLoading(true);

        try {
            // Call Backend Proxy
            const response = await fetch('http://localhost:3000/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ messages: chatHistory })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'Something went wrong');
            }

            const botResponse = data.choices[0].message.content;
            
            // Add bot message to UI
            addMessageToUI('bot', botResponse);
            
            // Update history
            chatHistory.push({ role: 'assistant', content: botResponse });

        } catch (error) {
            console.error('Chat Error:', error);
            addMessageToUI('bot', `⚠️ Error: ${error.message}. Please make sure the backend is running and configured correctly.`);
        } finally {
            showLoading(false);
            scrollToBottom();
        }
    });

    function addMessageToUI(role, content) {
        const messageDiv = document.createElement('div');
        messageDiv.classList.add('message', role);
        
        // Simple Markdown Rendering
        messageDiv.innerHTML = formatContent(content);
        
        messagesList.appendChild(messageDiv);
        scrollToBottom();
    }

    function formatContent(text) {
        // Basic bold
        text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        // Simple code blocks
        text = text.replace(/`(.*?)`/g, '<code>$1</code>');
        // Newlines
        text = text.replace(/\n/g, '<br>');
        return text;
    }

    function showLoading(show) {
        if (show) {
            typingIndicator.classList.remove('hidden');
            sendBtn.disabled = true;
            sendBtn.style.opacity = '0.5';
        } else {
            typingIndicator.classList.add('hidden');
            sendBtn.disabled = false;
            sendBtn.style.opacity = '1';
        }
    }

    function scrollToBottom() {
        chatViewport.scrollTop = chatViewport.scrollHeight;
    }
});
