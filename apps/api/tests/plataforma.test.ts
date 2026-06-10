import { describe, it, expect } from 'vitest';
import { escopoEmpresa, ehDev, type JwtPayload } from '../src/middleware/auth.js';

const dev: JwtPayload = { sub: 'd', email: 'dev@x', papel: 'master', papelSistema: 'dev', empresaIds: [], grupoId: null };
const suporte: JwtPayload = { sub: 'u', email: 'sup@x', papel: 'master', papelSistema: 'suporte', empresaIds: [], grupoId: null };
const masterA: JwtPayload = { sub: 'm', email: 'm@a', papel: 'master', papelSistema: null, grupoId: 'gA', empresaIds: ['a1', 'a2'] };
const staffA: JwtPayload = { sub: 's', email: 's@a', papel: 'staff', papelSistema: null, grupoId: 'gA', empresaIds: ['a1'] };

describe('ADR-013 — isolamento por grupo (DEV vs Master)', () => {
  it('DEV (papelSistema=dev) enxerga TODOS os grupos (sem filtro)', () => {
    expect(escopoEmpresa(dev)).toBeUndefined();
    expect(escopoEmpresa(dev, 'qualquer')).toBe('qualquer');
    expect(ehDev(dev)).toBe(true);
  });

  it('papéis de sistema reservados (suporte/auditoria) NÃO têm poderes ainda', () => {
    expect(ehDev(suporte)).toBe(false);
    // sem empresas atribuídas, suporte não enxerga nada até o épico #64/#65 definir
    expect(escopoEmpresa(suporte)).toEqual({ in: ['__sem_acesso__'] });
  });

  it('Master é preso ao próprio grupo (NÃO vê tudo)', () => {
    // sem empresaId -> só as empresas do grupo dele (não undefined!)
    expect(escopoEmpresa(masterA)).toEqual({ in: ['a1', 'a2'] });
    // empresa do grupo -> ok
    expect(escopoEmpresa(masterA, 'a1')).toBe('a1');
    // empresa de OUTRO grupo -> bloqueado
    expect(escopoEmpresa(masterA, 'b9')).toEqual({ in: ['__sem_acesso__'] });
  });

  it('Staff continua restrito às empresas atribuídas', () => {
    expect(escopoEmpresa(staffA)).toEqual({ in: ['a1'] });
    expect(escopoEmpresa(staffA, 'a2')).toEqual({ in: ['__sem_acesso__'] });
  });
});
