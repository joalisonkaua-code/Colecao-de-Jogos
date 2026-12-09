import AppError from '../errors/AppError.js';

// Rota que não existe: responde JSON em vez do HTML padrão do Express.
export function rotaNaoEncontrada(req, res) {
  res.status(404).json({ erro: 'Rota não encontrada' });
}

export default function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof AppError) {
    return res.status(err.status).json({ erro: err.message });
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ erro: 'JSON inválido' });
  }

  // Outros erros do Express/body-parser (corpo grande demais, charset
  // desconhecido...) são culpa do cliente: nunca podem virar 500.
  if (Number.isInteger(err.status) && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ erro: 'Requisição inválida' });
  }

  console.error(err);
  res.status(500).json({ erro: 'Erro interno no servidor' });
}
