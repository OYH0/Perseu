import { describe, it, expect } from 'vitest';
import { decidirAnuncio } from './aviso-critico';

const a = (id: string) => ({ id, titulo: `Alerta ${id}` });

describe('decidirAnuncio', () => {
  it('primeira observação não anuncia nada — só registra o que já existia', () => {
    const r = decidirAnuncio([a('1'), a('2'), a('3')], null);
    expect(r.anunciar).toEqual([]);
    expect(r.vistos.sort()).toEqual(['1', '2', '3']);
  });

  it('anuncia só o que chegou depois', () => {
    const r = decidirAnuncio([a('1'), a('2'), a('3')], ['1', '2']);
    expect(r.anunciar.map((x) => x.id)).toEqual(['3']);
  });

  it('não reanuncia o mesmo alerta na consulta seguinte', () => {
    const primeira = decidirAnuncio([a('1'), a('2')], ['1']);
    expect(primeira.anunciar.map((x) => x.id)).toEqual(['2']);
    const segunda = decidirAnuncio([a('1'), a('2')], primeira.vistos);
    expect(segunda.anunciar).toEqual([]);
  });

  /** Dez pop-ups seguidos fazem o usuário desligar tudo — e aí perde o que importa. */
  it('respeita o teto e devolve o excedente como contagem', () => {
    const dez = Array.from({ length: 10 }, (_, i) => a(String(i)));
    const r = decidirAnuncio(dez, [], 3);
    expect(r.anunciar).toHaveLength(3);
    expect(r.excedente).toBe(7);
  });

  it('mesmo estourando o teto, marca TODOS como vistos — nada volta na rodada seguinte', () => {
    const dez = Array.from({ length: 10 }, (_, i) => a(String(i)));
    const r = decidirAnuncio(dez, [], 3);
    expect(decidirAnuncio(dez, r.vistos, 3).anunciar).toEqual([]);
  });

  it('alerta lido sai da memória — ela não cresce sem limite', () => {
    const r1 = decidirAnuncio([a('1'), a('2')], null);
    const r2 = decidirAnuncio([a('2')], r1.vistos); // o 1 foi lido
    expect(r2.vistos).toEqual(['2']);
    expect(r2.anunciar).toEqual([]);
  });

  it('lista vazia não quebra e não anuncia', () => {
    expect(decidirAnuncio([], ['1']).anunciar).toEqual([]);
    expect(decidirAnuncio([], null).vistos).toEqual([]);
  });

  it('alerta que volta depois de sumir é anunciado de novo — é um evento novo', () => {
    const r1 = decidirAnuncio([a('1')], null);
    const r2 = decidirAnuncio([], r1.vistos);
    const r3 = decidirAnuncio([a('1')], r2.vistos);
    expect(r3.anunciar.map((x) => x.id)).toEqual(['1']);
  });
});
