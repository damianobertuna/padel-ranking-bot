const express = require('express');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');

const app = express();
app.use(express.json());

// 1. Semaforo di stato
let isBotReady = false;

// 2. Configurazione del Client per Ubuntu ARM via Snap
const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
        executablePath: '/usr/bin/chromium-browser', // Usiamo il browser appena installato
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

// 3. Generazione del QR Code
client.on('qr', qr => {
    qrcode.generate(qr, { small: true });
    console.log('📱 Scansiona questo QR Code con WhatsApp dal tuo telefono!');
});

// 4. Bot Pronto
client.on('ready', () => {
    isBotReady = true;
    console.log('✅ Bot di RanKING Padel connesso e pronto!');
});

// 5. Gestione disconnessione e reset semaforo
client.on('disconnected', (reason) => {
    isBotReady = false;
    console.log('❌ Bot disconnesso o sessione invalidata:', reason);
});

// 6. Utility per leggere l'ID del gruppo
client.on('message', message => {
    console.log(`Messaggio da: ${message.from} | Testo: ${message.body}`);
});

client.initialize();

app.post('/api/notify', async (req, res) => {
    // --- BLOCCO DEL SEMAFORO ---
    if (!isBotReady) {
        console.log('⏳ Richiesta bloccata: il bot non è ancora pronto.');
        return res.status(503).send({ error: 'Il bot si sta ancora avviando o attende la scansione del QR code.' });
    }

    // CONTROLLO DI SICUREZZA
    const authHeader = req.headers['authorization'];
    const SECRET_TOKEN = 'a352d865690e7d348eb4a71f86aa0c715b418db9a29f962c32b2a8ff7089fd51';

    if (authHeader !== `Bearer ${SECRET_TOKEN}`) {
        console.log('⛔ Tentativo di accesso bloccato');
        return res.status(401).send({ error: 'Non autorizzato' });
    }

    const { groupId, message } = req.body;

    if (!groupId || !message) {
        return res.status(400).send({ error: 'Mancano groupId o message' });
    }

    // Normalizziamo l'input in un array per gestire trasparentemente sia stringhe singole che array
    const targetGroups = Array.isArray(groupId) ? groupId : [groupId];
    const results = [];

    try {
        // Ciclo for classico per mantenere l'esecuzione sequenziale e rispettare i timer
        for (let i = 0; i < targetGroups.length; i++) {
            const currentGroupId = targetGroups[i];
		console.log(`🔍 DEBUG ID [${i}]:`, JSON.stringify(currentGroupId), `| Tipo:`, typeof currentGroupId, `| Lunghezza:`, currentGroupId.length);
            
            try {
                await client.sendMessage(currentGroupId, message);
                console.log(`✅ Notifica inviata al gruppo: ${currentGroupId}`);
                results.push({ groupId: currentGroupId, status: 'success' });
            } catch (err) {
                console.error(`❌ Errore invio al gruppo ${currentGroupId}:`, err);
                results.push({ groupId: currentGroupId, status: 'error', error: err.message });
            }

            // Inseriamo il Jitter (ritardo casuale anti-ban) solo se NON siamo all'ultimo elemento
            if (i < targetGroups.length - 1) {
                const jitterMs = Math.floor(Math.random() * 3000) + 2000; // Tra 2 e 5 secondi
                console.log(`⏳ Attesa di ${jitterMs}ms per bypassare l'antispam...`);
                await new Promise(resolve => setTimeout(resolve, jitterMs));
            }
        }

        // Restituiamo un 200 OK con i dettagli, utile per far loggare a Supabase se qualche gruppo è fallito
        res.status(200).send({ success: true, results });

    } catch (error) {
        console.error('💥 Errore critico nel gestore delle notifiche:', error);
        res.status(500).send({ error: 'Errore interno del bot' });
    }
});

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`🚀 Server Express in ascolto sulla porta ${PORT}`);
});
