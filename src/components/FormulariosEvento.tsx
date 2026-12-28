// Formulários do evento: criar/editar, escalar a equipe, remarcar e cancelar.
// As travas (horário, personagem, fantasia) são do banco; aqui elas só
// aparecem antes, para a pessoa não escolher o que vai ser recusado.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Campo, Dialogo, Linha, Marcador } from './Formulario';
import { SeletorBusca } from './ListaBusca';
import { FormContratante, FormLocal } from './FormulariosCadastro';
import { useEstado } from '../lib/estado';
import { disponibilidadeNoEvento } from './DisponibilidadeSemanal';
import { cancelarEvento, escalar, remarcarEvento, salvarEvento, tirarDaEscala, vazioParaNulo } from '../lib/acoes';
import { deCampos, diaCurto, hora, lerValor, moeda, paraCampos } from '../lib/formato';
import { profissionalDisponivel, ROTULO_FUNCAO, eventoRepetido } from '../lib/consultas';
import type { BaseDados, Evento, FuncaoEscala, SituacaoEvento } from '../lib/tipos';

const antes = (a: string, b: string) => new Date(a) < new Date(b);
const sobrepoe = (aInicio: string, aFim: string, bInicio: string, bFim: string) => antes(aInicio, bFim) && antes(bInicio, aFim);

/** Eventos ativos que ocupam o mesmo horário (inclui o próprio, para travas de personagem e fantasia) */
function eventosNoHorario(db: BaseDados, evento: Evento) {
  return db.eventos.filter((e) => e.situacao !== 'cancelado' && sobrepoe(e.inicio, e.fim, evento.inicio, evento.fim));
}

function validarHorario(data: string, inicio: string, fim: string) {
  if (!data || !inicio || !fim) return 'Informe a data e os horários de início e fim.';
  if (!antes(deCampos(data, inicio), deCampos(data, fim))) return 'O fim precisa ser depois do início.';
  return null;
}

// ---------------------------------------------------------------------
// Criar e editar
// ---------------------------------------------------------------------

export function FormEvento({ item, onFechar }: { item?: Evento; onFechar: () => void }) {
  const { db, cliente, executar, permissoes } = useEstado();
  const navegar = useNavigate();
  const inicio = item ? paraCampos(item.inicio) : { data: '', hora: '15:00' };
  const fim = item ? paraCampos(item.fim) : { data: '', hora: '18:00' };
  const valorAtual = item ? db.evento_financeiro.find((f) => f.evento_id === item.id)?.valor_contratado : undefined;

  const [titulo, setTitulo] = useState(item?.titulo ?? '');
  const [aniversariante, setAniversariante] = useState(item?.aniversariante ?? '');
  const [idade, setIdade] = useState(item?.idade?.toString() ?? '');
  const [contratante, setContratante] = useState(item?.contratante_id ?? '');
  const [local, setLocal] = useState(item?.local_id ?? '');
  const [data, setData] = useState(inicio.data);
  const [horaInicio, setHoraInicio] = useState(inicio.hora);
  const [horaFim, setHoraFim] = useState(fim.hora);
  const [situacao, setSituacao] = useState<SituacaoEvento>(item?.situacao ?? 'agendado');
  const [maquiagem, setMaquiagem] = useState(item?.tem_maquiagem ?? false);
  const [pessoas, setPessoas] = useState(item?.maquiagem_pessoas?.toString() ?? '0');
  const [orientacoes, setOrientacoes] = useState(item?.orientacoes ?? '');
  const [valor, setValor] = useState(valorAtual?.toString() ?? '');
  const [novoContratante, setNovoContratante] = useState(false);
  // O mesmo id em todas as tentativas desta janela: salvar de novo não duplica o evento
  const [novoId] = useState(() => crypto.randomUUID());

  // Ao cadastrar um contratante por aqui, ele já fica escolhido
  const idsAntes = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!idsAntes.current) return;
    const novo = db.contratantes.find((c) => !idsAntes.current!.has(c.id));
    if (novo) {
      setContratante(novo.id);
      idsAntes.current = null;
    }
  }, [db.contratantes]);

  // O mesmo para o local (buffet, casa, escola…)
  const [novoLocal, setNovoLocal] = useState(false);
  const locaisAntes = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!locaisAntes.current) return;
    const novo = db.locais.find((l) => !locaisAntes.current!.has(l.id));
    if (novo) {
      setLocal(novo.id);
      locaisAntes.current = null;
    }
  }, [db.locais]);

  // Nome sugerido a partir do aniversariante
  function mudarAniversariante(nome: string) {
    const sugestaoAnterior = aniversariante ? `Festa de ${aniversariante}` : '';
    if (!titulo || titulo === sugestaoAnterior) setTitulo(nome ? `Festa de ${nome}` : '');
    setAniversariante(nome);
  }

  const situacoes: SituacaoEvento[] = item ? ['agendado', 'confirmado', 'realizado'] : ['agendado', 'confirmado'];

  async function salvar() {
    let criado: string | undefined;
    const ok = await executar(async () => {
      criado = await salvarEvento(cliente, item?.id, {
        titulo: titulo.trim(), aniversariante: vazioParaNulo(aniversariante), idade: idade ? Number(idade) : null,
        contratante_id: contratante, local_id: local,
        inicio: deCampos(data, horaInicio), fim: deCampos(data, horaFim), situacao,
        tem_maquiagem: maquiagem, maquiagem_pessoas: maquiagem ? Number(pessoas) || 0 : 0,
        orientacoes: vazioParaNulo(orientacoes),
      }, permissoes.gestao ? lerValor(valor) : null, novoId);
    }, item ? 'Evento atualizado.' : 'Evento criado. Agora monte a equipe.');
    if (ok === true && !item && criado) navegar(`/eventos/${criado}`);
    return ok;
  }

  return (
    <>
      <Dialogo
        titulo={item ? `Editar ${item.titulo}` : 'Novo evento'}
        onFechar={onFechar}
        validar={() => (!titulo.trim() ? 'Informe o nome do evento.'
          : !contratante ? 'Escolha o contratante.'
          : !local ? 'Escolha o local.'
          : permissoes.gestao && valor.trim() && !((lerValor(valor) ?? -1) >= 0) ? 'Valor contratado inválido. Digite só o número, como 1800 ou 1.800,00.'
          : !item && data && horaInicio && eventoRepetido(db, contratante, deCampos(data, horaInicio), novoId)
            ? `Este cliente já tem um evento nesse dia e horário: "${eventoRepetido(db, contratante, deCampos(data, horaInicio), novoId)!.titulo}". Abra o que já existe.`
          : item && situacao === 'realizado' && item.situacao !== 'realizado'
            && !db.videos_eventos.some((video) => video.evento_id === item.id)
            ? 'Anexe o vídeo deste evento antes de marcá-lo como realizado.'
          : item ? null : validarHorario(data, horaInicio, horaFim))}
        onSalvar={salvar}
        textoSalvar={item ? 'Salvar' : 'Criar evento'}
      >
        <Linha>
          <Campo rotulo="Aniversariante">{(id) => <input id={id} value={aniversariante} onChange={(e) => mudarAniversariante(e.target.value)} autoFocus />}</Campo>
          <Campo rotulo="Idade">{(id) => <input id={id} type="number" min={0} max={120} value={idade} onChange={(e) => setIdade(e.target.value)} />}</Campo>
        </Linha>
        <Campo rotulo="Nome do evento" obrigatorio dica="Aparece no calendário e no PDF.">
          {(id) => <input id={id} value={titulo} onChange={(e) => setTitulo(e.target.value)} required placeholder="Festa da Laura" />}
        </Campo>
        <Linha>
          <Campo rotulo="Contratante" obrigatorio>
            {(id) => (
              <div className="com-botao">
                <SeletorBusca
                  id={id} rotulo="Contratante" valor={contratante} onMudar={setContratante}
                  opcoes={[{ valor: '', texto: 'Escolha…' }, ...[...db.contratantes].sort((a, b) => a.nome.localeCompare(b.nome)).map((c) => ({ valor: c.id, texto: c.nome }))]}
                />
                <button type="button" className="botao pequeno" onClick={() => {
                  idsAntes.current = new Set(db.contratantes.map((c) => c.id));
                  setNovoContratante(true);
                }}>Novo</button>
              </div>
            )}
          </Campo>
          <Campo rotulo="Local" obrigatorio>
            {(id) => (
              <div className="com-botao">
                <SeletorBusca
                  id={id} rotulo="Local" valor={local} onMudar={setLocal}
                  opcoes={[{ valor: '', texto: 'Escolha…' }, ...db.locais.filter((l) => l.ativo || l.id === local).map((l) => ({ valor: l.id, texto: l.nome }))]}
                />
                <button type="button" className="botao pequeno" onClick={() => {
                  locaisAntes.current = new Set(db.locais.map((l) => l.id));
                  setNovoLocal(true);
                }}>Novo</button>
              </div>
            )}
          </Campo>
        </Linha>
        <Linha>
          <Campo rotulo="Data" obrigatorio>{(id) => <input id={id} type="date" value={data} onChange={(e) => setData(e.target.value)} disabled={!!item} required />}</Campo>
          <Campo rotulo="Início" obrigatorio>{(id) => <input id={id} type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} disabled={!!item} required />}</Campo>
          <Campo rotulo="Fim" obrigatorio>{(id) => <input id={id} type="time" value={horaFim} onChange={(e) => setHoraFim(e.target.value)} disabled={!!item} required />}</Campo>
        </Linha>
        {item && <small className="suave" style={{ marginTop: -6 }}>Para mudar data ou horário, use “Remarcar” no evento: o motivo fica registrado.</small>}
        <Campo rotulo="Situação">
          {(id) => (
            <select id={id} value={situacao} onChange={(e) => setSituacao(e.target.value as SituacaoEvento)}>
              {situacoes.map((s) => <option key={s} value={s}>{{ agendado: 'Agendado', confirmado: 'Confirmado', realizado: 'Realizado', cancelado: 'Cancelado' }[s]}</option>)}
            </select>
          )}
        </Campo>
        <Marcador texto="Tem maquiagem" marcado={maquiagem} onMudar={setMaquiagem} />
        {maquiagem && (
          <Campo rotulo="Pessoas para maquiar" dica="Artistas e convidados que a maquiagem vai atender.">
            {(id) => <input id={id} type="number" min={0} value={pessoas} onChange={(e) => setPessoas(e.target.value)} />}
          </Campo>
        )}
        <Campo rotulo="Orientações para a equipe" dica="Uma por linha. Vão para o PDF da equipe.">
          {(id) => <textarea id={id} value={orientacoes} onChange={(e) => setOrientacoes(e.target.value)} rows={4} />}
        </Campo>
        {permissoes.gestao && (
          <Campo rotulo="Valor contratado (R$)" dica="Só a direção e a gerente veem.">
            {(id) => <input id={id} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="1800" />}
          </Campo>
        )}
      </Dialogo>
      {novoContratante && <FormContratante onFechar={() => setNovoContratante(false)} />}
      {novoLocal && <FormLocal onFechar={() => setNovoLocal(false)} />}
    </>
  );
}

// ---------------------------------------------------------------------
// Escalar a equipe
// ---------------------------------------------------------------------

export function FormEscala({ evento, onFechar }: { evento: Evento; onFechar: () => void }) {
  const { db, cliente, executar } = useEstado();
  const [funcao, setFuncao] = useState<FuncaoEscala>('artista');
  const [personagem, setPersonagem] = useState('');
  const [profissional, setProfissional] = useState('');
  const [fantasia, setFantasia] = useState('');
  const [maquiar, setMaquiar] = useState(evento.tem_maquiagem);
  const [horaMaquiagem, setHoraMaquiagem] = useState(() => {
    const umaHoraAntes = new Date(new Date(evento.inicio).getTime() - 60 * 60 * 1000).toISOString();
    return paraCampos(umaHoraAntes).hora;
  });

  const ocupacao = useMemo(() => {
    const noHorario = new Set(eventosNoHorario(db, evento).map((e) => e.id));
    const escalas = db.evento_escala.filter((x) => x.ativo && noHorario.has(x.evento_id));
    const nomeEvento = (id: string) => db.eventos.find((e) => e.id === id)?.titulo ?? 'outro evento';
    const ondeEsta = (filtro: (x: (typeof escalas)[number]) => boolean) => {
      const x = escalas.find(filtro);
      if (!x) return null;
      return x.evento_id === evento.id ? 'já está neste evento' : `ocupado: ${nomeEvento(x.evento_id)}`;
    };
    return {
      profissional: (id: string) => ondeEsta((x) => x.profissional_id === id),
      personagem: (id: string) => ondeEsta((x) => x.personagem_id === id),
      fantasia: (id: string) => ondeEsta((x) => x.fantasia_id === id),
    };
  }, [db, evento]);

  const profissionais = db.profissionais
    .filter((p) => profissionalDisponivel(db, p) && p.funcoes.includes(funcao))
    .filter((p) => funcao !== 'artista' || !personagem
      || db.profissional_personagens.some((x) => x.profissional_id === p.id && x.personagem_id === personagem))
    .sort((a, b) => a.nome.localeCompare(b.nome));

  const fantasias = db.fantasias.filter((f) => f.personagem_id === personagem && f.situacao !== 'inativa');
  const motivoFantasia = (f: (typeof fantasias)[number]) => {
    if ((f.situacao === 'limpeza' || f.situacao === 'manutencao')
      && (!f.previsao_disponivel || antes(evento.inicio, f.previsao_disponivel))) {
      return f.situacao === 'limpeza' ? 'em limpeza' : 'em manutenção';
    }
    return ocupacao.fantasia(f.id);
  };

  // Escolhe sozinho a primeira fantasia livre do personagem
  useEffect(() => {
    const livre = db.fantasias.find((f) => f.personagem_id === personagem && f.situacao !== 'inativa' && !motivoFantasia(f));
    setFantasia(livre?.id ?? '');
  }, [personagem]);

  return (
    <Dialogo
      titulo={`Escalar para ${evento.titulo}`}
      onFechar={onFechar}
      textoSalvar="Escalar"
      validar={() => (funcao === 'artista' && !personagem ? 'Escolha o personagem.' : !profissional ? 'Escolha quem vai.'
        : !profissionais.some((p) => p.id === profissional) ? 'Este profissional não está mais disponível. Escolha outra pessoa.' : null)}
      onSalvar={() => executar(() => escalar(cliente, {
        evento_id: evento.id, profissional_id: profissional, funcao,
        personagem_id: funcao === 'artista' ? personagem : null,
        fantasia_id: funcao === 'artista' && fantasia ? fantasia : null,
        maquiar: funcao === 'artista' && maquiar,
        horario_maquiagem: funcao === 'maquiador' && horaMaquiagem ? deCampos(paraCampos(evento.inicio).data, horaMaquiagem) : null,
      }), 'Equipe atualizada.')}
    >
      <Campo rotulo="Função">
        {(id) => (
          <select id={id} value={funcao} onChange={(e) => { setFuncao(e.target.value as FuncaoEscala); setProfissional(''); }}>
            {(['artista', 'produtor', 'maquiador'] as const).map((f) => <option key={f} value={f}>{ROTULO_FUNCAO[f]}</option>)}
          </select>
        )}
      </Campo>
      {funcao === 'artista' && (
        <Campo rotulo="Personagem" obrigatorio>
          {(id) => (
            <SeletorBusca
              id={id} rotulo="Personagem" valor={personagem} onMudar={(v) => { setPersonagem(v); setProfissional(''); }}
              opcoes={[{ valor: '', texto: 'Escolha…' }, ...db.personagens.filter((p) => p.ativo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map((p) => {
                const motivo = ocupacao.personagem(p.id);
                return { valor: p.id, texto: `${p.nome}${motivo ? ` (${motivo})` : ''}`, desativada: !!motivo };
              })]}
            />
          )}
        </Campo>
      )}
      <Campo
        rotulo={funcao === 'artista' ? 'Artista' : funcao === 'produtor' ? 'Quem produz' : 'Quem maquia'} obrigatorio
        dica={profissional
          ? `Disponibilidade informada: ${disponibilidadeNoEvento(db, profissional, evento.inicio, evento.fim).toLowerCase()}.`
          : funcao === 'artista' && personagem && !profissionais.length ? 'Nenhum artista ativo está cadastrado para este personagem.' : undefined}
      >
        {(id) => (
          <SeletorBusca
            id={id} rotulo="Profissional" valor={profissional} onMudar={setProfissional} disabled={funcao === 'artista' && !personagem}
            opcoes={[{ valor: '', texto: 'Escolha…' }, ...profissionais.map((p) => {
              const motivo = ocupacao.profissional(p.id);
              const disponibilidade = disponibilidadeNoEvento(db, p.id, evento.inicio, evento.fim);
              return { valor: p.id, texto: `${p.nome} (${motivo || disponibilidade})`, desativada: !!motivo };
            })]}
          />
        )}
      </Campo>
      {funcao === 'artista' && personagem && (
        <Campo rotulo="Fantasia" dica={fantasias.length ? undefined : 'Nenhuma fantasia cadastrada para este personagem.'}>
          {(id) => (
            <SeletorBusca
              id={id} rotulo="Fantasia" valor={fantasia} onMudar={setFantasia}
              opcoes={[{ valor: '', texto: 'Sem fantasia definida' }, ...fantasias.map((f) => {
                const motivo = motivoFantasia(f);
                return { valor: f.id, texto: `${f.identificacao} · ${f.tamanho ?? 'único'}${motivo ? ` (${motivo})` : ''}`, desativada: !!motivo };
              })]}
            />
          )}
        </Campo>
      )}
      {funcao === 'artista' && evento.tem_maquiagem && <Marcador texto="Vai ser maquiado(a)" marcado={maquiar} onMudar={setMaquiar} />}
      {funcao === 'maquiador' && (
        <Campo rotulo="Horário da maquiagem">{(id) => <input id={id} type="time" value={horaMaquiagem} onChange={(e) => setHoraMaquiagem(e.target.value)} />}</Campo>
      )}
    </Dialogo>
  );
}

export function FormTirarDaEscala({ escalaId, nome, onFechar }: { escalaId: string; nome: string; onFechar: () => void }) {
  const { cliente, executar } = useEstado();
  return (
    <Dialogo
      titulo={`Tirar ${nome} da equipe?`} onFechar={onFechar} perigo textoSalvar="Tirar da equipe"
      onSalvar={() => executar(() => tirarDaEscala(cliente, escalaId), `${nome} saiu da equipe.`)}
    >
      <p style={{ margin: 0 }}>A vaga fica no histórico e a pessoa recebe o aviso. Valores pendentes e reservas de veículo do evento serão cancelados; pagamentos já realizados e outros eventos permanecem no histórico.</p>
    </Dialogo>
  );
}

// ---------------------------------------------------------------------
// Remarcar e cancelar
// ---------------------------------------------------------------------

export function FormRemarcar({ evento, onFechar }: { evento: Evento; onFechar: () => void }) {
  const { cliente, executar } = useEstado();
  const atual = paraCampos(evento.inicio);
  const [data, setData] = useState(atual.data);
  const [horaInicio, setHoraInicio] = useState(atual.hora);
  const [horaFim, setHoraFim] = useState(paraCampos(evento.fim).hora);
  const [motivo, setMotivo] = useState('');

  return (
    <Dialogo
      titulo={`Remarcar ${evento.titulo}`} onFechar={onFechar} textoSalvar="Remarcar"
      validar={() => validarHorario(data, horaInicio, horaFim)
        ?? (!motivo.trim() ? 'Informe o motivo da remarcação.' : null)
        ?? (deCampos(data, horaInicio) === evento.inicio && deCampos(data, horaFim) === evento.fim ? 'A data e o horário são os mesmos de hoje.' : null)}
      onSalvar={() => executar(
        () => remarcarEvento(cliente, evento.id, deCampos(data, horaInicio), deCampos(data, horaFim), motivo.trim()),
        'Evento remarcado. A equipe recebe o aviso.',
      )}
    >
      <p className="suave" style={{ margin: 0 }}>Hoje: {diaCurto(evento.inicio)}, {hora(evento.inicio)} às {hora(evento.fim)}. A equipe continua escalada se estiver livre na nova data; se alguém tiver outro evento no horário, o banco recusa e avisa.</p>
      <Linha>
        <Campo rotulo="Nova data" obrigatorio>{(id) => <input id={id} type="date" value={data} onChange={(e) => setData(e.target.value)} required />}</Campo>
        <Campo rotulo="Início" obrigatorio>{(id) => <input id={id} type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} required />}</Campo>
        <Campo rotulo="Fim" obrigatorio>{(id) => <input id={id} type="time" value={horaFim} onChange={(e) => setHoraFim(e.target.value)} required />}</Campo>
      </Linha>
      <Campo rotulo="Motivo" obrigatorio>{(id) => <textarea id={id} value={motivo} onChange={(e) => setMotivo(e.target.value)} required rows={3} />}</Campo>
      <small className="suave">A reserva do veículo não muda sozinha: confira o transporte depois.</small>
    </Dialogo>
  );
}

export function FormCancelar({ evento, onFechar }: { evento: Evento; onFechar: () => void }) {
  const { cliente, executar, db, permissoes } = useEstado();
  const [motivo, setMotivo] = useState('');
  const [tipoMulta, setTipoMulta] = useState<'nenhuma' | 'percentual' | 'fixa'>('nenhuma');
  const [percentual, setPercentual] = useState('');
  const [valorFixo, setValorFixo] = useState('');
  const [justificativaMulta, setJustificativaMulta] = useState('');
  const valorContratado = db.evento_financeiro.find((item) => item.evento_id === evento.id)?.valor_contratado ?? 0;
  const percentualNumero = Number(percentual);
  const multaCalculada = tipoMulta === 'percentual' && percentualNumero > 0
    ? Math.round(valorContratado * percentualNumero) / 100 : 0;
  const multa = tipoMulta === 'percentual'
    ? { tipo: 'percentual' as const, percentual: percentualNumero, justificativa: justificativaMulta.trim() }
    : tipoMulta === 'fixa'
      ? { tipo: 'fixa' as const, valorFixo: Number(valorFixo), justificativa: justificativaMulta.trim() }
      : undefined;

  function validar() {
    if (!motivo.trim()) return 'Informe o motivo do cancelamento.';
    if (!permissoes.gestao || tipoMulta === 'nenhuma') return null;
    if (!justificativaMulta.trim()) return 'Informe a justificativa da multa.';
    if (tipoMulta === 'percentual') {
      if (valorContratado <= 0) return 'Defina o valor contratado para calcular a porcentagem.';
      if (!Number.isFinite(percentualNumero) || percentualNumero <= 0 || percentualNumero > 100) return 'Informe um percentual entre 0 e 100.';
      if (multaCalculada <= 0) return 'O percentual resulta em menos de R$ 0,01.';
    }
    if (tipoMulta === 'fixa' && (!Number.isFinite(Number(valorFixo)) || Number(valorFixo) <= 0)) return 'Informe um valor fixo maior que zero.';
    return null;
  }
  return (
    <Dialogo
      titulo={`Cancelar ${evento.titulo}?`} onFechar={onFechar} perigo textoSalvar="Cancelar evento"
      validar={validar}
      onSalvar={() => executar(() => cancelarEvento(cliente, evento.id, motivo.trim(), multa), 'Evento cancelado. Equipe, personagens e veículo foram liberados.')}
    >
      <p style={{ margin: 0 }}>O evento sai do calendário, a equipe é avisada e personagens, fantasias e veículo ficam livres. <strong>Um evento cancelado não pode ser reaberto</strong>: se o cliente voltar atrás, crie um evento novo.</p>
      <Campo rotulo="Motivo" obrigatorio>{(id) => <textarea id={id} value={motivo} onChange={(e) => setMotivo(e.target.value)} required rows={3} />}</Campo>
      {permissoes.gestao && <div className="cancelamento-multa">
        <Campo rotulo="Multa de cancelamento" dica="Opcional. Aplique somente quando estiver prevista para este cancelamento.">
          {(id) => <select id={id} value={tipoMulta} onChange={(e) => setTipoMulta(e.target.value as typeof tipoMulta)}>
            <option value="nenhuma">Não aplicar multa</option>
            <option value="percentual">Percentual do valor contratado</option>
            <option value="fixa">Valor fixo</option>
          </select>}
        </Campo>
        {tipoMulta === 'percentual' && <>
          <Campo rotulo="Percentual (%)" obrigatorio dica={`Valor contratado: ${moeda(valorContratado)}.`}>
            {(id) => <input id={id} type="number" min="0.01" max="100" step="0.01" inputMode="decimal" value={percentual} onChange={(e) => setPercentual(e.target.value)} required />}
          </Campo>
          {multaCalculada > 0 && <p className="cancelamento-multa-previa">Multa a registrar: <strong>{moeda(multaCalculada)}</strong></p>}
        </>}
        {tipoMulta === 'fixa' && <Campo rotulo="Valor da multa (R$)" obrigatorio>
          {(id) => <input id={id} type="number" min="0.01" step="0.01" inputMode="decimal" value={valorFixo} onChange={(e) => setValorFixo(e.target.value)} required />}
        </Campo>}
        {tipoMulta !== 'nenhuma' && <Campo rotulo="Justificativa da multa" obrigatorio>
          {(id) => <textarea id={id} value={justificativaMulta} onChange={(e) => setJustificativaMulta(e.target.value)} required rows={2} />}
        </Campo>}
      </div>}
    </Dialogo>
  );
}
