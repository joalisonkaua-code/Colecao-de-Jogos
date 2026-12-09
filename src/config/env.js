import jwt from 'jsonwebtoken';

// Confere o .env logo na inicialização, para o erro aparecer na hora certa
// (ao subir o servidor) e não no primeiro login.
if (!process.env.JWT_SECRET) {
  throw new Error(
    'JWT_SECRET não definido. Copie .env.example para .env e preencha o segredo.'
  );
}

const expiresIn = process.env.JWT_EXPIRES_IN || '1h';
try {
  jwt.sign({}, process.env.JWT_SECRET, { expiresIn });
} catch {
  throw new Error(`JWT_EXPIRES_IN inválido: "${expiresIn}". Use algo como 15m, 1h ou 7d.`);
}
