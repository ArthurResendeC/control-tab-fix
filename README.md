# Ctrl+Tab Previews (mod para o Zen via Sine)

Painel de Ctrl+Tab com miniatura, favicon e título de cada aba. É um port, para mod, do painel proposto no PR #12397 do `zen-browser/desktop` (autor: gordonn), código sob MPL 2.0.

## Instalação (Sine)

1. Em `about:config`:
   - `sine.allow-unsafe-js` → `true` (o Sine só roda JS de mods fora da loja com isso ligado)
   - `browser.ctrlTab.sortByRecentlyUsed` → `false` (desliga o painel nativo, que está quebrado no macOS, para ele não disputar o atalho)
2. Crie um repositório **público** no GitHub com `theme.json` e `ctrl-tab-previews.uc.js` na raiz e faça o push.
3. Nas configurações do Sine (`about:preferences`, seção do Sine), instale o mod colando a URL do repositório.
4. Reinicie o Zen (`Cmd+Q` e abrir de novo).

## Uso

Segure **Ctrl** e aperte **Tab** para avançar (com **Shift** para voltar; as setas **←/→** também funcionam). Solte o Ctrl para trocar de aba e aperte **Esc** para cancelar. Também dá para clicar num card.

As abas aparecem num carrossel horizontal: a selecionada fica no centro, em destaque, e as vizinhas ficam atrás, menores, deslizando com animação a cada troca. Embaixo, uma pílula mostra o favicon e o título da aba selecionada, uma bolinha por aba (até 10) e o contador `posição / total`. A animação respeita a opção do sistema de reduzir movimento.

As miniaturas são atualizadas ao abrir o painel (a aba selecionada e as vizinhas) e sempre que você sai de uma aba. Uma cópia fica salva no cache de miniaturas do Firefox, então abas descarregadas continuam mostrando a última imagem, mesmo depois de reiniciar o Zen.

## Prefs opcionais (`about:config`)

| Pref | Padrão | Efeito |
|---|---|---|
| `zen.mods.ctrl-tab-previews.enabled` | `true` | Liga/desliga o painel |
| `zen.mods.ctrl-tab-previews.sort-by-recent` | `true` | Ordem de uso recente (`false` = ordem das abas na barra) |
| `zen.mods.ctrl-tab-previews.show-pending` | `true` | Mostra abas comuns descarregadas (com a última miniatura salva, ou só o favicon). Fixadas e essenciais descarregadas nunca aparecem |

## Se algo não funcionar

Abra o Browser Toolbox (`Cmd+Option+Shift+I`, com `devtools.chrome.enabled` e `devtools.debugger.remote-enabled` ligados) e procure mensagens começando com `[ctrl-tab-previews]` no console.

- **Cards aparecem, mas as miniaturas ficam vazias:** confira se `browser.pagethumbnails.capturing_disabled` está `false`.
- **Nada aparece:** veja se o mod está ativo no Sine e se `sine.allow-unsafe-js` está ligado.
