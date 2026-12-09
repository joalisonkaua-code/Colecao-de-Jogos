import { Router } from 'express';
import autenticar from '../middlewares/autenticar.js';
import {
  listar,
  detalhar,
  cadastrar,
  editar,
  remover,
} from '../controllers/jogoController.js';

const router = Router();

router.get('/', listar); // aberto
router.get('/:id', detalhar); // aberto
router.post('/', autenticar, cadastrar); // logado
router.put('/:id', autenticar, editar); // dono (conferido no service)
router.delete('/:id', autenticar, remover); // dono (conferido no service)

export default router;
