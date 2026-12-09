import express from 'express';
import authRoutes from './routes/authRoutes.js';
import jogoRoutes from './routes/jogoRoutes.js';
import errorHandler, { rotaNaoEncontrada } from './middlewares/errorHandler.js';

const app = express();

app.disable('x-powered-by');
app.use(express.json());

app.get('/ok', (req, res) => {
  res.json({ status: 'ok' });
});

app.use('/auth', authRoutes);
app.use('/jogos', jogoRoutes);

app.use(rotaNaoEncontrada);
app.use(errorHandler); // sempre o último app.use

export default app;
