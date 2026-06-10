export interface ResultadoValidacaoSenha {
  valida: boolean;
  erros: string[];
}

/**
 * Spec §18.3: senha forte = 8+ chars, 1 maiúscula, 1 número, 1 especial.
 * Caracteres especiais: !@#$%^&*()_-+=[]{};:,.<>?/|~`'"\  (não inclui letras/dígitos/underscore... mas a spec exemplifica !@#$%).
 * Mantemos a definição estrita: !@#$%^&*()+=[]{};:,.<>?/|~`'"\\-
 */
const ESPECIAIS_REGEX = /[!@#$%^&*()+=\[\]{};:,.<>?/|~`'"\\\-]/;

export function validarSenhaForte(senha: string): ResultadoValidacaoSenha {
  const erros: string[] = [];

  if (senha.length < 8) {
    erros.push('Senha deve ter no mínimo 8 caracteres');
  }
  if (!/[A-Z]/.test(senha)) {
    erros.push('Senha deve conter pelo menos 1 letra maiúscula');
  }
  if (!/\d/.test(senha)) {
    erros.push('Senha deve conter pelo menos 1 número');
  }
  if (!ESPECIAIS_REGEX.test(senha)) {
    erros.push('Senha deve conter pelo menos 1 caractere especial');
  }

  return { valida: erros.length === 0, erros };
}
