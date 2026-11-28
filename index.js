const express = require('express');
const { WebSocketServer } = require('ws');
const http = require('http');

const app = express();
const server = http.createServer(app);

const PORT_ROUTES = {
    cabanature: 4000,
    omegadevsite: 3000
};

// Récupère toutes les requêtes sous forme de Buffer brut (brut pour le JSON, texte ou binaire)
app.use(express.raw({ type: '*/*', limit: '100mb' }));

const wss = new WebSocketServer({ server });

let localClient = null;
let requestIdCounter = 0;
const pendingRequests = new Map();

wss.on('connection', (ws) => {
    console.log('Serveur local connecté au tunnel !');
    localClient = ws;

    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            const resInfo = pendingRequests.get(data.id);
            if (resInfo) {

                const headers = { ...(data.headers || {}) };

if (resInfo.prefix !== 'omegadevsite') {
    Object.assign(headers, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
        'Access-Control-Allow-Headers':
            'Origin, X-Requested-With, Content-Type, Accept, Authorization'
    });
}

resInfo.res.writeHead(data.status, headers);
resInfo.res.end(data.body ? Buffer.from(data.body, 'base64') : '');
pendingRequests.delete(data.id);
};

resInfo.res.writeHead(data.status, headers);
                resInfo.res.end(data.body ? Buffer.from(data.body, 'base64') : '');
                pendingRequests.delete(data.id);
            }
        } catch (err) {
            console.error('Erreur lors du traitement du message WebSocket :', err.message);
        }
    });

    ws.on('close', () => {
        console.log('Serveur local déconnecté.');
        localClient = null;
    });
});

app.use((req, res, next) => {
    const pathPart = req.url.split('/')[1];

    // Omega's backend handles its own credentialed CORS and OPTIONS requests.
    if (pathPart === 'omegadevsite') {
        return next();
    }

    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.header('Access-Control-Allow-Headers', '*');

    if (req.method === 'OPTIONS') {
        return res.sendStatus(204);
    }

    next();
});

app.use((req, res) => {
    if (!localClient || localClient.readyState !== 1) {
        return res.status(502).send('Tunnel fermé : le serveur local ne répond pas.');
    }

    const pathPart = req.url.split('/')[1];

    const targetPort = PORT_ROUTES[pathPart];

    if (!targetPort) {
        return res.status(404).send('Préfixe inconnu');
    }

    const cleanUrl =
        req.url.replace(`/${pathPart}`, '') || '/';

    const reqId = requestIdCounter++;

    pendingRequests.set(reqId, { res });

    let rawBody = null;

    if (
        req.body &&
        Buffer.isBuffer(req.body) &&
        req.body.length > 0
    ) {
        rawBody = req.body.toString('base64');
    }

    localClient.send(
        JSON.stringify({
            id: reqId,
            targetPort,
            method: req.method,
            url: cleanUrl,
            headers: req.headers,
            body: rawBody
        })
    );
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Relais tunnel actif sur le port ${PORT}`);
});
