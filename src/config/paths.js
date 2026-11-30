import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const PROJECT_ROOT = path.join(__dirname, '..', '..');

// Carrega o .env da raiz do motor (idempotente: não sobrescreve o que já existe)
dotenv.config({ path: path.join(PROJECT_ROOT, '.env'), quiet: true });

const resolveFromRoot = (target) =>
  path.isAbsolute(target) ? target : path.resolve(PROJECT_ROOT, target);

/**
 * Cofre de dados do negócio (histórico de ofertas + logs de alerta).
 * Fica FORA do repositório do motor: dados não são código.
 * Sobrescreva com VAULT_DIR no .env (relativo à raiz do motor ou absoluto).
 */
export const DATA_DIR = resolveFromRoot(process.env.VAULT_DIR || '../02-dados');
export const VAULT_FILE = path.join(DATA_DIR, 'offers_vault.json');
export const ALERTS_DIR = path.join(DATA_DIR, 'alerts_log');
export const TELEMETRY_DIR = path.join(DATA_DIR, 'telemetria');
export const PIPELINE_STATE_FILE = process.env.PIPELINE_STATE_FILE || path.join(TELEMETRY_DIR, 'pipeline_state.json');

// Produtos/ofertas ficam FORA do repositório do motor.
// Padrão: <fabrica-low-ticket>/03-ofertas/incubadora (relativo à raiz do motor: 01-motor).
export const OFFERS_OUTPUT_DIR = resolveFromRoot(process.env.OFFERS_OUTPUT_DIR || '../03-ofertas/incubadora');
export const OFFERS_ROOT = OFFERS_OUTPUT_DIR;
export const INCUBATOR_DIR = OFFERS_OUTPUT_DIR;

export function ensureDataDir() {
  for (const dir of [DATA_DIR, ALERTS_DIR, TELEMETRY_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
  return DATA_DIR;
}

export function ensureOffersRoot() {
  if (!fs.existsSync(OFFERS_OUTPUT_DIR)) fs.mkdirSync(OFFERS_OUTPUT_DIR, { recursive: true });
  return OFFERS_OUTPUT_DIR;
}
