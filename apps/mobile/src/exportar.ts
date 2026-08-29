/**
 * Baixa um PDF da API e abre a folha de compartilhamento do sistema.
 *
 * Por que não é só abrir a URL: os endpoints de `/export` exigem Bearer token, e
 * um link aberto no navegador do aparelho não carrega o header — voltaria 401.
 * Então o download passa pela mesma instância axios autenticada, o arquivo é
 * gravado no diretório de cache do app e entregue ao `Sharing`, que é como o
 * usuário de celular espera receber um documento: mandar no WhatsApp do contador,
 * salvar no Drive, imprimir.
 *
 * Cache e não documentos: é um artefato descartável, o sistema limpa sozinho.
 */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { api } from './api';

export interface ResultadoExport {
  ok: boolean;
  /** Mensagem pronta para mostrar ao usuário quando `ok` for false. */
  erro?: string;
}

/**
 * @param rota  caminho em /export (ex.: '/export/relatorios.pdf')
 * @param nome  nome do arquivo que o usuário vai ver
 */
export async function exportarPdf(
  rota: string,
  nome: string,
  params: Record<string, string | undefined>,
): Promise<ResultadoExport> {
  try {
    if (!(await Sharing.isAvailableAsync())) {
      return { ok: false, erro: 'Este aparelho não permite compartilhar arquivos.' };
    }

    const resp = await api.get<ArrayBuffer>(rota, { params, responseType: 'arraybuffer' });

    // Escreve os bytes direto: `write` aceita Uint8Array, então não passa por
    // base64 — que em RN exigiria um encoder próprio e dobraria a memória do PDF.
    const arquivo = new File(Paths.cache, nome);
    if (arquivo.exists) arquivo.delete(); // exportar de novo sobrescreve
    arquivo.create();
    arquivo.write(new Uint8Array(resp.data));

    await Sharing.shareAsync(arquivo.uri, { mimeType: 'application/pdf', dialogTitle: nome, UTI: 'com.adobe.pdf' });
    return { ok: true };
  } catch (e) {
    const status = (e as { response?: { status?: number } })?.response?.status;
    if (status === 403) return { ok: false, erro: 'Você não tem permissão para exportar este relatório.' };
    return { ok: false, erro: 'Não foi possível gerar o PDF. Tente de novo.' };
  }
}
