import { Router } from 'express';
import autenticar from '../middlewares/autenticar.js';
import * as authController from '../controllers/authController.js';

const router = Router();

router.post('/cadastro', authController.cadastrar); // aberto
router.post('/login', authController.login); // aberto
router.get('/perfil', autenticar, authController.perfil); // logado

export default router;
