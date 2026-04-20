const mongoose = require('mongoose');
const fs = require('fs');

const MONGODB_URI = 'mongodb://127.0.0.1:27017/chatbot';

const userSchema = new mongoose.Schema({
    email: String,
    name: String,
    queries: [String],
    createdAt: Date
});
const User = mongoose.models.User || mongoose.model('User', userSchema);

async function exportDatabase() {
    try {
        console.log('Connecting to MongoDB...');
        await mongoose.connect(MONGODB_URI);
        console.log('Connected! Extracting user data...');

        const users = await User.find({}).lean();
        
        if (users.length === 0) {
            console.log('No users found in the database yet.');
        } else {
            console.log(`Found ${users.length} users. Exporting to JSON...`);
            fs.writeFileSync('users_export.json', JSON.stringify(users, null, 2));
            console.log('✅ Successfully exported all data to "users_export.json"!');
        }

    } catch (err) {
        console.error('Error:', err);
    } finally {
        mongoose.disconnect();
    }
}

exportDatabase();
