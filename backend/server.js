require('dotenv').config();
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Rate Limiting
const limiter = rateLimit({
    windowMs: 1 * 60 * 1000,
    max: 20,
    message: { error: 'Too many requests, please try again later.' }
});
app.use('/api/', limiter);

// MongoDB Setup
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/chatbot';
mongoose.connect(MONGODB_URI)
    .then(() => console.log('Connected to MongoDB'))
    .catch(err => console.error('MongoDB connection error:', err));

const userSchema = new mongoose.Schema({
    email: { type: String, unique: true, required: true },
    name: { type: String, required: true },
    queries: [{ type: String }],
    createdAt: { type: Date, default: Date.now }
});
const User = mongoose.models.User || mongoose.model('User', userSchema);

// Knowledge Base Loader
function getKnowledgeBaseContext() {
    const kbPath = path.join(__dirname, 'knowledge');
    let context = "Company Knowledge Base:\n";
    try {
        if (!fs.existsSync(kbPath)) return "";
        const files = fs.readdirSync(kbPath);
        for (const file of files) {
            if (file.endsWith('.txt') || file.endsWith('.md')) {
                const content = fs.readFileSync(path.join(kbPath, file), 'utf8');
                context += `\n--- [${file}] ---\n${content}\n`;
            }
        }
    } catch (e) {
        console.error('Error reading knowledge base:', e);
    }
    return context;
}

/**
 * Normalizes responses from different providers to a unified format for the frontend
 */
function normalizeResponse(data, provider) {
    if (provider === 'google') {
        // Native Gemini response structure
        return {
            choices: [{
                message: {
                    content: data.candidates?.[0]?.content?.parts?.[0]?.text || 'No response from AI.'
                }
            }]
        };
    }
    // OpenAI/OpenRouter already matches the expected format
    return data;
}

/**
 * Formats request body for different providers
 */
function formatRequestBody(messages, model, provider) {
    if (provider === 'google') {
        const contents = messages.filter(m => m.role !== 'system').map(m => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: String(m.content) }]
        }));
        
        const sysMsg = messages.find(m => m.role === 'system');
        if (sysMsg) {
            if (contents.length > 0 && contents[0].role === 'user') {
                contents[0].parts[0].text = sysMsg.content + "\n\nUser Query: " + contents[0].parts[0].text;
            } else {
                contents.unshift({ role: 'user', parts: [{ text: sysMsg.content }] }, { role: 'model', parts: [{ text: 'Understood.' }] });
            }
        }
        return { contents };
    }
    return {
        model: model,
        messages: messages,
        temperature: 0.7,
        max_tokens: 1000
    };
}

app.get('/api/user/:email', async (req, res) => {
    try {
        const user = await User.findOne({ email: req.params.email });
        if (user && user.name) return res.json({ name: user.name });
        return res.json({ name: null });
    } catch (err) {
        return res.status(500).json({ error: 'DB Error' });
    }
});

app.post('/api/chat', async (req, res) => {
    let { messages, userEmail, userName } = req.body;
    const provider = process.env.PROVIDER_TYPE || 'openai';
    const apiKey = process.env.API_KEY;
    const model = process.env.LLM_MODEL;
    let apiUrl = process.env.LLM_API_URL;

    if (!messages) return res.status(400).json({ error: 'Messages are required' });
    if (!apiKey) return res.status(500).json({ error: 'API Key missing in .env' });

    // Database interaction for persistent memory
    let userContext = "";
    if (userEmail) {
        try {
            const existingUser = await User.findOne({ email: userEmail });
            if (existingUser && existingUser.name) {
                const pastQueries = existingUser.queries ? existingUser.queries.slice(-5).join(" | ") : "None";
                userContext = `\n\n[USER PROFILE]\nYou are talking to an existing returning user. Their name is: ${existingUser.name}.\nTheir recent past queries were: ${pastQueries}\nPlease greet them warmly by their name!`;
            }

            const userQueries = messages
                .filter(m => m.role === 'user')
                .map(m => m.content);

            await User.updateOne(
                { email: userEmail },
                { 
                    $set: { name: userName || "Unknown" },
                    $addToSet: { queries: { $each: userQueries } }
                },
                { upsert: true }
            );
            console.log(`Saved queries to MongoDB for user: ${userEmail}`);
        } catch (err) {
            console.error('DB Error:', err);
        }
    }

    // Prepend System Context
    const systemInstruction = `You are a strict and helpful customer support agent for Cezen Technologies Pvt Ltd.
${getKnowledgeBaseContext()}
IMPORTANT INSTRUCTIONS:
- You must exclusively use the provided Company Knowledge Base context to answer queries. 
- You are strictly forbidden from making assumptions, drawing conclusions, or generating information that is not explicitly stated in the context provided.
- If the user's question cannot be answered using only the provided context, politely inform them that you do not have that information.
- If you offer the user multiple choices, YOU MUST format EACH choice exactly like this on a new line: [BUTTON: The Option Text]
- CRITICAL INTERACTION RULE: For EVERY category (Sales, Technical, General Inquiry, etc.), you MUST prioritize asking questions using BUTTONS. Guide the user through a step-by-step interactive questionnaire section by section. In each step, present multiple reasonable choices using the [BUTTON: Option Text] format instead of asking open-ended text questions. Present only ONE question at a time and wait for their input before moving to the next step.
- ONLY AFTER the user has completed your guided button flow and you have gathered all necessary context, provide them with the appropriate contact email and phone number from the Knowledge Base.
- END OF CONVERSATION RULE: Whenever you provide the final resolution or contact details to conclude a query, you MUST ALWAYS provide a button to return to the main menu formatted exactly like this: [BUTTON: Back to Main Menu]
- If the user asks to go "Back to Main Menu", you must restart the flow and present the initial top-level categories again using buttons: [BUTTON: Sales] [BUTTON: Technical] [BUTTON: General Query].
- If the user asks about Sales or Technical support for the first time, you MUST ask them to provide their email address before beginning the questionnaire. Explain you need it to look up their account.
- CRITICAL FOR EMAIL GATING: If you are instructed to ask for their email address, you MUST exclusively say: "Please provide your email address" word for word.${userContext}`;

    messages = [{ role: 'system', content: systemInstruction }, ...messages];

    try {
        console.log(`[Proxy] Requesting ${provider} (${model})...`);

        let headers = { 'Content-Type': 'application/json' };
        let finalUrl = apiUrl;

        // Configuration based on provider
        if (provider === 'google') {
            finalUrl = `${apiUrl}?key=${apiKey.trim()}`;
        } else {
            headers['Authorization'] = `Bearer ${apiKey.trim()}`;
            // OpenRouter specific headers (highly recommended to avoid 401/403)
            headers['HTTP-Referer'] = 'http://localhost:3000';
            headers['X-Title'] = 'Secure Chatbot';
        }

        const body = formatRequestBody(messages, model, provider);

        const response = await fetch(finalUrl, {
            method: 'POST',
            headers: headers,
            body: JSON.stringify(body)
        });

        const data = await response.json();

        if (!response.ok) {
            console.error(`[AI Provider Error] Status: ${response.status}`);
            console.error(JSON.stringify(data, null, 2));
            return res.status(response.status).json({
                error: data.error?.message || data.error || 'The AI provider returned an error.'
            });
        }

        const normalized = normalizeResponse(data, provider);
        res.json(normalized);

    } catch (error) {
        console.error('[Server Error]', error);
        res.status(500).json({ error: 'Failed to communicate with the AI provider.' });
    }
});

app.listen(PORT, () => {
    console.log(`Chatbot Server running at http://localhost:${PORT}`);
    console.log(`Active Provider: ${process.env.PROVIDER_TYPE}`);
});
