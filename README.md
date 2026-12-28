# Ctrl+Tab Previews

Mod para o [Zen Browser](https://zen-browser.app), instalado pelo [Sine](https://github.com/CosmoCreeper/Sine), que troca o `Ctrl+Tab` padrão por um carrossel com miniaturas das abas.

![Painel de Ctrl+Tab passando pelas miniaturas das abas em carrossel](assets/demo.gif)

Funciona no macOS e no Linux (testado no CachyOS).

## O que ele faz

- **Carrossel de abas:** a aba selecionada fica no centro, em destaque, com as vizinhas menores ao lado.
- **Ordem de uso recente:** um toque em `Ctrl+Tab` volta para a última aba usada. Também dá para seguir a ordem da barra.
- **Miniaturas atualizadas:** a aba selecionada e as vizinhas são recapturadas enquanto você navega pelo painel, e cada aba é capturada quando você sai dela.
- **Abas descarregadas:** continuam na lista com a última miniatura salva, mesmo depois de reiniciar o Zen. Sem miniatura, o card mostra o favicon e o título.
- **Rodapé:** favicon e título da aba selecionada, uma bolinha por aba (até 10 abas) e o contador `posição / total`.
- **Integração com o Zen:** usa a cor de destaque do tema e respeita a opção do sistema de reduzir movimento.

Fixadas e essenciais descarregadas não aparecem no painel. Em janelas privadas, o mod não salva miniaturas em disco.

## Instalação

Você precisa do Zen com o [Sine](https://github.com/CosmoCreeper/Sine#%EF%B8%8F-installation) instalado.

1. Em `about:config`, ajuste as duas prefs:

   | Pref | Valor | Motivo |
   |---|---|---|
   | `sine.allow-unsafe-js` | `true` | **Obrigatória.** Sem ela, o Sine ignora o JavaScript de mods de fora da loja: o mod aparece ativado, mas não faz nada |
   | `browser.ctrlTab.sortByRecentlyUsed` | `false` | Desliga o painel nativo, para ele não disputar o atalho |

2. Nas configurações do Zen, abra a seção do Sine e instale o mod com a URL deste repositório:

   ```
   https://github.com/ArthurResendeC/control-tab-fix
   ```

3. Feche o Zen por completo e abra de novo.

As prefs valem por perfil: repita o passo 1 em cada computador ou perfil.

## Atalhos

No macOS, a tecla também é `Ctrl`, não `Cmd`.

| Ação | Atalho |
|---|---|
| Abrir o painel e avançar | `Ctrl+Tab` |
| Voltar | `Ctrl+Shift+Tab` |
| Navegar com o painel aberto | `←` / `→` |
| Ir para a aba selecionada | Soltar o `Ctrl` |
| Ir direto para uma aba | Clicar no card |
| Cancelar | `Esc` |

## Configurações

Opcionais, em `about:config`. Se a pref não existir, crie como booleana.

| Pref | Padrão | Efeito |
|---|---|---|
| `zen.mods.ctrl-tab-previews.enabled` | `true` | Liga ou desliga o painel |
| `zen.mods.ctrl-tab-previews.sort-by-recent` | `true` | Ordem de uso recente. Com `false`, segue a ordem das abas na barra |
| `zen.mods.ctrl-tab-previews.show-pending` | `true` | Mostra abas comuns descarregadas |

## Se algo não funcionar

- **O mod está ativado, mas o atalho não muda:** confira se `sine.allow-unsafe-js` está `true` e reinicie o Zen.
- **O painel não abre:** é preciso ter pelo menos duas abas que possam aparecer na lista. Fixadas e essenciais descarregadas não contam.
- **Os cards aparecem sem miniatura:** confira se `browser.pagethumbnails.capturing_disabled` está `false`.

Para investigar, ligue `devtools.chrome.enabled` e `devtools.debugger.remote-enabled`, abra o Browser Toolbox (`Cmd+Option+Shift+I` no macOS, `Ctrl+Alt+Shift+I` no Linux) e procure por `[ctrl-tab-previews]` no console. Se `window.gZenCtrlTabPreviews` retornar `undefined`, o mod não foi carregado.

## Créditos e licença

Port do painel proposto por gordonn no [PR #12397](https://github.com/zen-browser/desktop/pull/12397) do Zen. Código sob a [MPL 2.0](http://mozilla.org/MPL/2.0/).
