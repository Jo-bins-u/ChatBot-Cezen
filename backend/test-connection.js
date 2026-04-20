require('dotenv').config();

async function testConnection() {
    const provider = process.env.PROVIDER_TYPE || 'openai';
    const apiKey = process.env.API_KEY;
    const model = process.env.LLM_MODEL;
    const apiUrl = process.env.LLM_API_URL;

    console.log(`--- AI Connection Diagnostic ---`);
    console.log(`Provider Type: ${provider}`);
    console.log(`Model:         ${model}`);
    console.log(`Target URL:    ${apiUrl}`);
    console.log(`Key Found:     ${apiKey ? 'Yes' : 'No'}`);
    console.log(`--------------------------------`);

    let finalUrl = apiUrl;
    let headers = { 'Content-Type': 'application/json' };
    let body = {};

    if (provider === 'google') {
        finalUrl = `${apiUrl}?key=${apiKey.trim()}`;
        body = { contents: [{ parts: [{ text: "Say 'Hello, Connection Successful!'" }] }] };
    } else {
        headers['Authorization'] = `Bearer ${apiKey.trim()}`;
        headers['HTTP-Referer'] = 'http://localhost:3000';
        headers['X-Title'] = 'Secure Chatbot Diagnostic';
        body = {
            model: model,
            messages: [{ role: 'user', content: "Say 'Hello, Connection Successful!'" }],
            max_tokens: 20
        };
    }

    try {
        const response = await fetch(finalUrl, {
            method: 'POST',
            headers: headers,
            body: JSON.stringify(body)
        });

        const data = await response.json();

        if (response.ok) {
            console.log("✅ SUCCESS!");
            if (provider === 'google') {
                console.log("Response:", data.candidates?.[0]?.content?.parts?.[0]?.text);
            } else {
                console.log("Response:", data.choices?.[0]?.message?.content);
            }
        } else {
            console.error("❌ FAILED Status:", response.status);
            console.error("Error Details:", JSON.stringify(data, null, 2));
            
            if (response.status === 401 || response.status === 403) {
                console.log("\n💡 Suggestion: This key might not be for the 'openai' (OpenRouter) provider. Try switching PROVIDER_TYPE=google in your .env file.");
            }
        }
    } catch (err) {
        console.error("❌ FETCH ERROR:", err.message);
    }
}

testConnection();
