require('dotenv').config();
const express = require('express');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');

const app = express();
app.use(express.json());

// 1. State flag
let isBotReady = false;

// 2. Client configuration for Ubuntu ARM via Snap
const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
        executablePath: '/usr/bin/chromium-browser', // Using the newly installed browser
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--no-first-run',
            '--no-zygote',
            '--disable-gpu'
        ],
    }
});

// 3. QR Code generation
client.on('qr', qr => {
    qrcode.generate(qr, { small: true });
    console.log('📱 Scan this QR Code with WhatsApp from your phone!');
});

// 4. Bot Ready
client.on('ready', () => {
    isBotReady = true;
    console.log('✅ RanKING Padel Bot connected and ready!');
});

// 5. Disconnection handling and state reset
client.on('disconnected', (reason) => {
    isBotReady = false;
    console.log('❌ Bot disconnected or session invalidated:', reason);
});

// 6. Utility to read the group ID
client.on('message', message => {
    console.log(`Message from: ${message.from} | Text: ${message.body}`);
});

client.initialize();

app.post('/api/notify', async (req, res) => {
    // --- STATE BLOCK ---
    if (!isBotReady) {
        console.log('⏳ Request blocked: the bot is not ready yet.');
        return res.status(503).send({ error: 'The bot is still starting or waiting for the QR code scan.' });
    }

    // SECURITY CHECK
    const authHeader = req.headers['authorization'];
    const SECRET_TOKEN = process.env.WHATSAPP_BOT_SECRET;
    console.log(SECRET_TOKEN);

    if (authHeader !== `Bearer ${SECRET_TOKEN}`) {
        console.log('⛔ Access attempt blocked');
        return res.status(401).send({ error: 'Unauthorized' });
    }

    const { groupId, message } = req.body;

    if (!groupId || !message) {
        return res.status(400).send({ error: 'Missing groupId or message' });
    }

    // Normalize input into an array to transparently handle both single strings and arrays
    const targetGroups = Array.isArray(groupId) ? groupId : [groupId];
    const results = [];

    try {
        // Classic for loop to keep execution sequential and respect timers
        for (let i = 0; i < targetGroups.length; i++) {
            const currentGroupId = targetGroups[i];
                console.log(`🔍 DEBUG ID [${i}]:`, JSON.stringify(currentGroupId), `| Type:`, typeof currentGroupId, `| Length:`, currentGroupId.length);

            try {
                await client.sendMessage(currentGroupId, message);
                console.log(`✅ Notification sent to group: ${currentGroupId}`);
                results.push({ groupId: currentGroupId, status: 'success' });
            } catch (err) {
                console.error(`❌ Error sending to group ${currentGroupId}:`, err);
                results.push({ groupId: currentGroupId, status: 'error', error: err.message });
            }

            // Insert Jitter (random anti-ban delay) only if we are NOT at the last element
            if (i < targetGroups.length - 1) {
                const jitterMs = Math.floor(Math.random() * 5000) + 10000; // Between 10 and 15 seconds
                console.log(`⏳ Waiting ${jitterMs}ms to bypass antispam...`);
                await new Promise(resolve => setTimeout(resolve, jitterMs));
            }
        }

        // Return a 200 OK with details, useful for logging in Supabase if any group failed
        res.status(200).send({ success: true, results });

    } catch (error) {
        console.error('💥 Critical error in the notification handler:', error);
        res.status(500).send({ error: 'Internal bot error' });
    }
});

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`🚀 Express server listening on port ${PORT}`);
});
