# Bio Bench

Bancada local de estudos de biologia em português. A interface React e TypeScript usa Mol* para visualizar estruturas. A API FastAPI usa RDKit para pequenas moléculas, Gemmi para proteínas e SQLite para projetos, conversas, anotações e revisões.

## Executar

Requer Python 3.11, Node.js 22.12 ou superior, npm, uv e um navegador com WebGL. No diretório deste projeto, execute:

```bash
uv venv --python 3.11 .venv
uv pip install --python .venv/bin/python -r backend/requirements.txt
npm ci --prefix frontend
./iniciar.sh
```

Abra [a bancada local](http://127.0.0.1:5173). A [documentação da API](http://127.0.0.1:8000/docs) fica disponível na mesma máquina. Ctrl+C encerra os dois serviços. O banco padrão fica em `backend/data/bio-bench.sqlite3`. Para escolher outro arquivo, defina `BIO_BENCH_DB` antes de iniciar.

## Conversa com IA

Na aba **Assistente**, você pode perguntar sobre a estrutura aberta ou pedir uma edição didática de uma molécula. Uma edição sugerida pela IA aparece como prévia e só é aplicada após confirmação. A aba **Editar** oferece operações manuais. Selecione o átomo na visualização 3D ou na lista, gere a prévia e escolha **Aplicar** ou **Descartar**. **Histórico de revisões** permite consultar as revisões e desfazer a última alteração. A aba **Anotações** salva observações associadas a resíduos de proteínas.

Por padrão, a API envia as perguntas ao Ollama local em `http://127.0.0.1:11434/v1/chat/completions` usando `qwen3:4b-instruct`. O Ollama precisa estar em execução com o modelo instalado. Para usar outro provedor compatível com a API OpenAI Chat Completions e saída JSON (`response_format: {"type":"json_object"}`), configure as variáveis no ambiente do processo da API antes de iniciar:

```bash
export BIO_BENCH_CHAT_URL='http://127.0.0.1:11434/v1/chat/completions'
export BIO_BENCH_CHAT_MODEL='qwen3:4b-instruct'
```

`BIO_BENCH_CHAT_KEY` é opcional e enviado como token Bearer, para provedores que exigem autenticação. Ao escolher um provedor remoto, a pergunta, o contexto estrutural e até 12 mensagens recentes da conversa são enviados a ele. A edição manual e a biblioteca funcionam sem o provedor de IA.

## Experimentar

1. Abra o etanol na biblioteca. Selecione o oxigênio, escolha a troca de elemento e informe `S`. Compare a prévia, confirme a alteração e use o histórico para conferir a revisão.
2. No etanol original, selecione o oxigênio e peça ao chat “Substitua este oxigênio por enxofre”. Confira a proposta antes de aplicá-la.
3. Abra a mioglobina, selecione um resíduo e salve uma observação. O exemplo usa coordenadas experimentais da [entrada 1MBN do Protein Data Bank](https://www.rcsb.org/structure/1MBN). Para as pequenas moléculas, a bancada calcula uma conformação 3D aproximada.

## Testes de regressão

Os três testes da API ficam em `backend/tests/test_workbench.py`. Instale as dependências de teste no ambiente virtual e execute-os na raiz do projeto:

```bash
uv pip install --python .venv/bin/python pytest httpx
.venv/bin/python -m pytest -q backend/tests
```

Eles verificam prévia, aplicação, desfazer e rejeição de prévias desatualizadas; preservação da estrutura após uma importação inválida; e persistência de anotações de resíduos ao reabrir o projeto. O teste de chat simula a resposta do provedor, portanto não exige Ollama nem acesso à rede.
