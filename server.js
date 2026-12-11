const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// !!! ВСТАВЬ СЮДА СВОЙ ТОКЕН БОТА ИЗ @BotFather !!!
const BOT_TOKEN = '9215384636:AAFUueMTNEpe4o7bi9lV7xZmFkrIIWgrEKc';

// Простая база данных в файле
const DB_FILE = './db.json';
if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, JSON.stringify({ users: {}, matches: [] }));
const getDB = () => JSON.parse(fs.readFileSync(DB_FILE));
const saveDB = (data) => fs.writeFileSync(DB_FILE, JSON.stringify(data));

// Проверка подписи Telegram (защита от взлома)
function validateTelegramData(initData) {
    if (!initData) return null;
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return null;
    params.delete('hash');
    
    const dataCheckString = Array.from(params.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}=${v}`).join('\n');
        
    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
    const signature = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
    
    if (signature !== hash) return null;
    return JSON.parse(params.get('user'));
}

// Авторизация по initData
app.post('/api/auth', (req, res) => {
    const { initData } = req.body;
    const tgUser = validateTelegramData(initData);
    if (!tgUser) return res.status(401).json({ error: 'Взлом не пройдет!' });

    const db = getDB();
    if (!db.users[tgUser.id]) {
        db.users[tgUser.id] = { 
            id: tgUser.id, name: tgUser.first_name, rating: 1500, 
            pts: 0, tickets: 0, giftStreak: 0, lastGiftDate: null 
        };
        saveDB(db);
    }
    res.json({ user: db.users[tgUser.id] });
});

// Завершение матча (начисление ELO)
app.post('/api/match', (req, res) => {
    const { initData, result } = req.body; // result: 'win' | 'lose'
    const tgUser = validateTelegramData(initData);
    if (!tgUser) return res.status(401).json({ error: 'Auth failed' });

    const db = getDB();
    const user = db.users[tgUser.id];
    
    let eloDiff = result === 'win' ? 15 : (result === 'lose' ? -12 : 0);
    user.rating = Math.max(100, user.rating + eloDiff);
    user.pts += result === 'win' ? 250 : 50;
    
    db.matches.push({ id: Date.now(), tgId: tgUser.id, result, date: new Date() });
    saveDB(db);

    res.json({ rating: user.rating, pts: user.pts, eloDiff });
});

// Получение подарка
app.post('/api/gift', (req, res) => {
    const { initData } = req.body;
    const tgUser = validateTelegramData(initData);
    if (!tgUser) return res.status(401).json({ error: 'Auth failed' });

    const db = getDB();
    const user = db.users[tgUser.id];
    const today = new Date().toDateString();

    if (user.lastGiftDate === today) return res.status(400).json({ error: 'Уже получено' });

    const reward = 400 + (user.giftStreak * 50);
    user.pts += reward;
    user.giftStreak = user.giftStreak === 6 ? 0 : user.giftStreak + 1;
    user.lastGiftDate = today;
    if (user.giftStreak === 0) user.tickets++;

    saveDB(db);
    res.json({ reward, giftStreak: user.giftStreak, pts: user.pts });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server started on port ${PORT}`));
