import * as jogoService from '../services/jogoService.js';

export function listar(req, res) {
  res.status(200).json(jogoService.listar());
}

export function detalhar(req, res) {
  res.status(200).json(jogoService.detalhar(req.params.id));
}

export function cadastrar(req, res) {
  const jogo = jogoService.cadastrar(req.usuario.id, req.body);
  res.status(201).json(jogo);
}

export function editar(req, res) {
  const jogo = jogoService.editar(req.params.id, req.usuario.id, req.body);
  res.status(200).json(jogo);
}

export function remover(req, res) {
  jogoService.remover(req.params.id, req.usuario.id);
  res.status(204).end();
}
