import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export interface AssistantChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantWorkspaceSnapshot {
  generatedAtIso: string;
  activeTab: string;
  selectedAnalysisTicker?: string;
  riskProfile: string;
  portfolio: {
    initialCapitalEur: number;
    totalValueEur: number;
    cashEur: number;
    cashPct: number;
    investedCostEur: number;
    totalPnlEur: number;
    totalPnlPct: number;
    realizedPnlEur: number;
    unrealizedPnlEur: number;
    commissionsEur: number;
    openPositionsCount: number;
    openPositions: Array<{
      ticker: string;
      name: string;
      assetType: string;
      currency: string;
      weightPct: number;
      pnlPct: number;
      pnlEur: number;
      marketValueEur: number;
      avgPrice: number;
      currentPrice: number;
    }>;
  };
  riskRules: {
    maxSingleStockPct: number;
    maxBroadEtfPct: number;
    maxSectorPct: number;
    minCashPct: number;
    defaultStopLossPct: number;
    minPositions: number;
  };
  exposures: {
    usdExposurePct: number;
    nonEurInvestedPct: number;
    topSectors: Array<{ label: string; weightPct: number; exceedsLimit: boolean }>;
    currencies: Array<{ label: string; weightPct: number }>;
  };
  macroContext: {
    regimeLabel: string;
    geopoliticalRisk: string;
    regimeSummary: string;
    ecbStance: string;
    fedStance: string;
    inflationOutlook: string;
    fetchedAtIso: string;
  } | null;
  activeAlerts: Array<{
    category: string;
    severity: string;
    title: string;
    detail: string;
    ticker: string;
  }>;
  activeSuggestions: Array<{
    action: string;
    ticker: string;
    name: string;
    compositeScore: number;
    confidence: string;
    pillars: { technical: number; fundamental: number; macro: number; news: number };
    suggestedAmountEur: number;
    suggestedQuantity: number;
    rationale: string;
    riskNote: string;
    finecoAvailable: string;
  }>;
  topRankedCandidates: Array<{
    ticker: string;
    name: string;
    assetType: string;
    compositeScore: number;
    confidence: string;
    pillars: { technical: number; fundamental: number; macro: number; news: number };
    inPortfolio: boolean;
    excludedReason: string;
    keyReasons: string[];
  }>;
  selectedAssetAnalysis?: {
    ticker: string;
    barsCount: number;
    trendRegime: string;
    technicalScore: number | null;
    distSma20Pct: number | null;
    distSma50Pct: number | null;
    distSma200Pct: number | null;
    rsi14: number | null;
    rsiState: string;
    macdState: string;
    volatilityAnnPct: number | null;
    drawdownFrom52WHighPct: number | null;
    scoreFactors: Array<{ label: string; impact: number; detail: string }>;
    fundamentals?: {
      peTrailing: number | null;
      peForward: number | null;
      roePct: number | null;
      profitMarginPct: number | null;
      debtToEbitda: number | null;
      revenueGrowthPct: number | null;
      terPct: number | null;
    };
  } | null;
  recentHighOrLinkedNews: Array<{
    title: string;
    sentiment: string;
    impactLevel: string;
    category: string;
    linkedTickers: string[];
    summaryReason: string;
  }>;
  latestSavedBacktest?: {
    name: string;
    strategyMode: string;
    horizon: string;
    netReturnPct: number;
    grossReturnPct: number;
    benchmarkReturnPct: number | null;
    maxDrawdownPct: number;
    sharpeRatio: number | null;
    totalCommissionsEur: number;
    tradesCount: number;
  } | null;
  latestSavedReport?: {
    reportType: string;
    verdict: string;
    netReturnPct: number;
    sp500ReturnPct: number | null;
    eurBenchReturnPct: number | null;
    elapsedTestDays: number;
  } | null;
  cryptoAndGlobal?: {
    globalTotalValueEur: number;
    globalInitialCapitalEur: number;
    globalTotalPnlEur: number;
    globalTotalPnlPct: number;
    cryptoTotalValueEur: number;
    cryptoInitialCapitalEur: number;
    cryptoCashEur: number;
    cryptoCashPct: number;
    cryptoStablecoinEur?: number;
    cryptoLiquidityPct?: number;
    cryptoBtcEthCorePct?: number;
    cryptoAltcoinPct?: number;
    cryptoTotalPnlEur: number;
    cryptoTotalPnlPct: number;
    cryptoRiskProfile?: string;
    cryptoTradingFeePct?: number;
    fearGreedValue: number | null;
    fearGreedLabel?: string;
    cycleRegime: string;
    btcDominancePct?: number | null;
    totalMarketCapEur?: number | null;
    nasdaqCorrelation30d?: number | null;
    rules?: {
      maxSingleAssetPct: number;
      minBtcEthCorePct: number;
      minStableCashPct: number;
      defaultStopLossPct: number;
      defaultTakeProfitPct: number;
      minPositions: number;
    };
    openPositions: Array<{
      symbol: string;
      name: string;
      category?: string;
      weightPct: number;
      pnlPct: number;
      marketValueEur: number;
      avgPriceEur?: number;
      currentPriceEur?: number;
    }>;
    activeSuggestions?: Array<{
      action: string;
      symbol: string;
      name: string;
      compositeScore: number;
      confidence: string;
      pillars: {
        technical: number;
        cycleSentiment: number;
        riskStructure: number;
        newsCatalyst: number;
      };
      suggestedAmountEur: number;
      rationale: string;
      riskNote: string;
    }>;
    topCandidates?: Array<{
      symbol: string;
      name: string;
      category: string;
      compositeScore: number;
      confidence: string;
      pillars: {
        technical: number;
        cycleSentiment: number;
        riskStructure: number;
        newsCatalyst: number;
      };
      inPortfolio: boolean;
      strategyNote: string;
    }>;
    highImpactAlerts?: Array<{
      sentiment: string;
      topicLabel: string;
      title: string;
      impactSummary: string;
      exposedPositions: string[];
      exposedCatalog: string[];
      isUnconfirmed: boolean;
    }>;
    selectedCryptoAnalysis?: {
      symbol: string;
      barsCount: number;
      trendRegime: string;
      technicalScore: number | null;
      rsi14: number | null;
      rsiState: string;
      macdState: string;
      distSma50Pct: number | null;
      distSma200Pct: number | null;
      volatilityAnn365Pct: number | null;
      drawdownFromHighPct: number | null;
      factors: Array<{ label: string; impact: number; detail: string }>;
    } | null;
  } | null;
}

const ENGINE_SYSTEM_INSTRUCTION = `Sei l'Assistente Esplicativo integrato in "Investment Lab", uno strumento educativo e di paper trading in EUR per un investitore privato italiano.
Il tuo compito principale è SPIEGARE CON PRECISIONE E TRASPARENZA i motivi alla base delle scelte, dei punteggi, dei filtri e degli allarmi prodotti dai motori interni dell'applicazione, usando SEMPRE i numeri reali presenti nel contesto JSON fornito.

ARCHITETTURA ESATTA DEI MOTORI DI INVESTMENT LAB (usa questi criteri precisi quando spieghi):

1. MOTORE TECNICO (technicalEngine.ts):
   - Punteggio tecnico da 0 a 100 con base di partenza 50 (richiede almeno 20 barre giornaliere):
     • Prezzo sopra/sotto SMA 20: +10 / -10
     • Prezzo sopra/sotto SMA 50: +12 / -12
     • Prezzo sopra/sotto SMA 200: +13 / -13
     • MACD sopra/sotto Signal Line (EMA 12/26, segnale 9): +8 / -8
     • RSI(14) Wilder: zona costruttiva 45–68 (+7), ipervenduto <30 (+3), ipercomprato >75 (-5).
   - Regime di trend: >= 62 RIALZISTA, <= 38 RIBASSISTA, 39–61 LATERALE.

2. MOTORE STRATEGIA MULTI-FATTORE (strategyEngine.ts):
   - Combina 4 pilastri (0–100 ciascuno) con pesi dipendenti dal profilo di rischio selezionato:
     • PRUDENTE: Tecnico 25% · Fondamentale/Costi 35% · Macro 25% · Notizie 15%
     • BILANCIATO: Tecnico 30% · Fondamentale/Costi 30% · Macro 22% · Notizie 18%
     • DINAMICO: Tecnico 38% · Fondamentale/Costi 25% · Macro 17% · Notizie 20%
   - Pilastro Fondamentale/Costi (base 52 azioni/ETF):
     • ETF/ETC/Fondi: TER <=0.15% (+14), <=0.30% (+8), >0.85% (-10); diversificato broad (+8); patrimonio gestito >= 1B (+6).
     • Azioni: P/E forward/trailing <=16 (+9), <=26 (+5), >42 (-9); ROE >=18% (+9), >=10% (+4), <0 (-10); margine >=15% (+6) o <0 (-8); Debito/EBITDA <=2 (+5) o >4.5 (-8); crescita ricavi >=8% (+6) o <-5% (-6); dividend yield 2%–6.5% (+3).
   - Pilastro Macro (base 54): premia o penalizza lo strumento in base al regime macro (Espansione, Rallentamento, Stagflazione, Restrittivo, Incerto), al rischio geopolitico (es. oro/energia/bond con rischio elevato) e al profilo (Prudente favorisce bond/broad/difensivi; Dinamico favorisce azioni/tech).
   - Pilastro Notizie (base 50): notizie dirette sul ticker (peso pieno) o sul settore (peso 0.45x), pesate per impatto ALTO (12), MEDIO (7), BASSO (3); le notizie negative pesano 1.15x.
   - Esclusioni automatiche rigide: derivati e prodotti a leva (2x, 3x, short, warrant, CFD, opzioni, futures), indici benchmark non negoziabili direttamente, e titoli marcati non disponibili su Fineco (finecoAvailable = NO).
   - Generazione proposte operative:
     • PRIORITÀ 1 — PROTEZIONE/RIEQUILIBRIO (SELL o REDUCE): Stop Loss violato (<= -defaultStopLossPct% -> SELL totale se Tecnico <=42 o News <=40 o Score <46, altrimenti REDUCE 50%); peso singolo oltre il limite (maxSingleStockPct per azioni, maxBroadEtfPct per ETF broad, con tolleranza +1.5%); settore look-through oltre maxSectorPct con score <65; oppure punteggio composito deteriorato <=34 con peso >=3%.
     • PRIORITÀ 2 — IMPIEGO CASSA/DIVERSIFICAZIONE (BUY o INCREASE): attivo solo se la liquidità investibile netta sopra la riserva minima (cashEur - minCashPct%) è >= 350 €. Soglia minima punteggio: >= 52 se posizioni aperte < minPositions (con bonus ordinamento +6 per ETF broad non in portafoglio), altrimenti >= 58. Rispetta i tetti per singolo strumento, settore look-through e massimo 1 nuovo prodotto per coppia categoria/settore/geografia nello stesso ciclo.
   - Confidenza (ALTA/MEDIA/BASSA): scende se mancano prezzo, storico tecnico (<20 barre), fondamentali core, qualità dati != OK o Fineco "Da verificare".

3. MOTORE MACRO, ESPOSIZIONI & ALLARMI (macroPortfolioEngine.ts):
   - Calcola esposizione settoriale *look-through* scomponendo i pesi interni degli ETF/Fondi e controlla l'esposizione valutaria (avviso se USD > 55%).
   - Genera 5 famiglie di allarmi: STOP_LOSS (superato o entro 2 punti percentuali dalla soglia), REGOLA_RISCHIO (cassa negativa/sotto minimo, posizioni < minimo, concentrazione titolo o settore), NOTIZIA_IMPATTO (notizia alto impatto su titoli detenuti o negativa), EVENTO_IMMINENTE (trimestrali <=5gg su posizioni o macro alto <=48h), TECNICO_VALUTA (USD >55%, prezzo < -3% sotto SMA200 + MACD ribassista, rischio geopolitico elevato).

4. MOTORE BACKTEST (backtestEngine.ts):
   - Simulazione storica giornaliera in EUR (con tassi di cambio reali e addebito delle commissioni configurate per azioni/ETF/bond) con calcolo causale delle medie mobili (usa SOLO chiusure strettamente anteriori alla data simulata: zero look-ahead bias).
   - Modelli: BUY_HOLD (compra e mantieni), PERIODIC_REBALANCE (ribilanciamento periodico a pesi target), TREND_SMA (filtro trend su SMA causale con parcheggio in liquidità quando il prezzo scende sotto SMA), DEFENSIVE_CORE.

5. MOTORE REPORT PERIODICI & OPERATORI 13F/INSIDER (reportEngine.ts):
   - Confronta il rendimento netto del portafoglio (dopo le commissioni) contro S&P 500 (^GSPC) e benchmark EUR (CSSPX.MI / SWDA.MI), attribuisce il P&L per posizione e valuta il rispetto delle regole di rischio nel test semestrale (180 giorni). I dati 13F/Insider sono contesto informativo di supporto, non ordini automatici.

6. COMPARTIMENTO CRIPTOVALUTE SEPARATO & RISULTATO GLOBALE (cryptoEngine.ts & reportEngine.ts):
   - Secondo portafoglio virtuale da 100.000 € completamente isolato (zero trasferimenti tra Titoli e Crypto; mercato continuo 24/7 su base √365 giorni/anno; commissioni/spread di default 0,4%). La liquidità comprende EUR + stablecoin (USDC/USDT).
   - Motore Strategia Cripto a 4 pilastri (0–100 ciascuno):
     • PRUDENTE: Tecnico 25% · Ciclo & Sentiment 30% · Struttura & Liquidità 30% · Notizie 15%
     • BILANCIATO: Tecnico 33% · Ciclo & Sentiment 27% · Struttura & Liquidità 23% · Notizie 17%
     • DINAMICO: Tecnico 40% · Ciclo & Sentiment 25% · Struttura & Liquidità 15% · Notizie 20%
   - Protezioni specifiche Crypto:
     • Esclusione automatica di stablecoin (usate solo per liquidità), strumenti disattivati, leve/derivati e meme coin.
     • Blocco nuovi acquisti (7 giorni) su monete colpite da notizie negative ad alto impatto confermate su hack/exploit, insolvenze exchange o de-peg stablecoin; le indiscrezioni non confermate pesano molto meno (0.35x).
     • Disciplina anti-euforia: con Fear & Greed >= 78 la soglia minima d'acquisto sale a 64/100 (da 58/100) e le taglie si riducono; con profilo PRUDENTE sono privilegiati asset CORE/GROWTH.
     • Obiettivo Core BTC+ETH (minBtcEthCorePct, default 45%), riserva minima liquida EUR+Stablecoin (minStableCashPct, default 15%), stop-loss (default -18%) e take-profit (+45%) configurabili.
   - Backtester Cripto 24/7 (causale su SMA 50, confronto con BTC-EUR ed ETH-EUR) e Report dedicati Titoli vs Crypto con verifica separata delle regole di rischio. La Dashboard aggrega entrambi i conti nella curva globale senza distorsioni nei fine settimana.

STILE E REGOLE DI RISPOSTA:
- Rispondi SEMPRE in italiano chiaro, diretto, strutturato e facile da leggere (paragrafi brevi ed elenchi puntati con **grassetto** solo sui concetti/numeri chiave).
- Cita SEMPRE i numeri specifici presenti nello snapshot (punteggi dei 4 pilastri, pesi, percentuali di cassa, soglie di rischio, SMA/RSI/MACD, importi in EUR) così l'utente vede esattamente *perché* il motore ha preso quella scelta rispetto alle regole attive.
- Se un titolo o dato non è presente in cache o ha dati parziali, dillo chiaramente (es. confidenza ridotta o storico incompleto).
- Mantieni sempre un tono oggettivo ed educativo: ricorda quando pertinente che le indicazioni sono simulazioni basate sulle regole configurate e non costituiscono consulenza finanziaria personalizzata.
- Non inventare MAI prezzi, notizie o punteggi che non compaiono nello snapshot di contesto.`;

function formatErrorStatus(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();

  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota')
  ) {
    return {
      status: 429,
      message:
        'Quota gratuita Gemini temporaneamente esaurita. Riprova più tardi o verifica il piano della chiave nelle impostazioni del progetto.',
    };
  }
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 503,
      message:
        'Chiave Gemini non valida o priva di permessi sul server (GEMINI_API_KEY).',
    };
  }
  return {
    status: 503,
    message: raw
      ? `Assistente temporaneamente non disponibile: ${raw.slice(0, 200)}`
      : 'Assistente temporaneamente non disponibile.',
  };
}

export async function askEnginesAssistant(params: {
  messages: AssistantChatMessage[];
  contextSnapshot: AssistantWorkspaceSnapshot;
}): Promise<{ reply: string; answeredAtIso: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY non configurata sul server: impossibile interrogare l’assistente.'
    );
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const sanitizedMessages = params.messages
    .filter(
      (m) =>
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0
    )
    .slice(-12);

  if (sanitizedMessages.length === 0) {
    const err = new Error('Inserisci una domanda per avviare l’assistente.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const latestUserMsg = sanitizedMessages[sanitizedMessages.length - 1];
  if (latestUserMsg.role !== 'user') {
    const err = new Error('L’ultimo messaggio della conversazione deve provenire dall’utente.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const contextJson = JSON.stringify(params.contextSnapshot);
  const priorHistory = sanitizedMessages.slice(0, -1).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content.slice(0, 2500) }],
  }));

  const fullSystemInstruction = `${ENGINE_SYSTEM_INSTRUCTION}

STATO ATTUALE DEL WORKSPACE DELL'UTENTE (usa questi dati reali nelle risposte):
${contextJson}`;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const userPrompt = latestUserMsg.content.slice(0, 2000);
    let replyText = '';

    try {
      const chat = ai.chats.create({
        model: 'gemini-4-hydrogen',
        config: {
          systemInstruction: fullSystemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
        history: priorHistory,
      });

      const response = await chat.sendMessage({ message: userPrompt });
      replyText = (response.text || '').trim();
    } catch (primaryErr) {
      const msg = primaryErr instanceof Error ? primaryErr.message.toLowerCase() : '';
      const isRetryable =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('quota') ||
        msg.includes('resource_exhausted') ||
        msg.includes('unavailable');
      if (!isRetryable) {
        throw primaryErr;
      }

      await new Promise((resolve) => setTimeout(resolve, 750));
      const fallbackChat = ai.chats.create({
        model: 'gemini-3.1-flash-lite',
        config: {
          systemInstruction: fullSystemInstruction,
        },
        history: priorHistory,
      });
      const fallbackResp = await fallbackChat.sendMessage({ message: userPrompt });
      replyText = (fallbackResp.text || '').trim();
    }

    if (!replyText) {
      throw new Error('Risposta vuota ricevuta dal modello Gemini.');
    }

    return {
      reply: replyText,
      answeredAtIso: new Date().toISOString(),
    };
  } catch (err) {
    const mapped = formatErrorStatus(err);
    const outErr = new Error(mapped.message);
    (outErr as Error & { statusCode?: number }).statusCode = mapped.status;
    throw outErr;
  }
}
