require('dotenv').config();

async function testKey() {
    const apiKey = process.env.API_KEY;
    const apiUrl = process.env.LLM_API_URL;
    const model = process.env.LLM_MODEL;

    console.log('Testing with API URL:', apiUrl);
    console.log('Model:', model);
    console.log('Key (partial):', apiKey.substring(0, 10) + '...');

    try {
        const response = await fetch(apiUrl, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'HTTP-Referer': 'http://localhost:3000',
                'X-Title': 'Secure Chatbot Test'
            },
            body: JSON.stringify({
                model: model,
                messages: [{ role: 'user', content: 'Say hello' }],
                max_tokens: 10
            })
        });

        const data = await response.json();
        if (response.ok) {
            console.log('SUCCESS!');
            console.log('Response:', data.choices[0].message.content);
        } else {
            console.error('FAILED with status:', response.status);
            console.error('Error Details:', JSON.stringify(data, null, 2));
        }
    } catch (error) {
        console.error('FETCH ERROR:', error.message);
    }
}

testKey();
