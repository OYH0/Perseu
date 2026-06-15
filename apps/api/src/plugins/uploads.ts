import type { FastifyPluginAsync } from 'fastify';
import fp from 'fastify-plugin';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// apps/api/src/plugins/ -> apps/api/uploads/
export const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');

const uploadsPlugin: FastifyPluginAsync = async (app) => {
  await mkdir(UPLOADS_DIR, { recursive: true });

  await app.register(multipart, {
    limits: {
      fileSize: 2 * 1024 * 1024, // 2 MB — suficiente para logo
      files: 1,
    },
  });

  await app.register(fastifyStatic, {
    root: UPLOADS_DIR,
    prefix: '/uploads/',
    decorateReply: false,
    setHeaders: (res) => {
      // logos são públicos (não vinculam ao auth) — cache curto
      res.setHeader('cache-control', 'public, max-age=60');
      // Hardening (#auditoria Fase 1): impede MIME sniffing e neutraliza
      // qualquer SVG/HTML malicioso que chegue à pasta (script não executa).
      res.setHeader('x-content-type-options', 'nosniff');
      res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    },
  });
};

export default fp(uploadsPlugin);
