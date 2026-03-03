/* ============================================================
   PUT-CALL PARITY ARBITRAGE TRAINER  (Simplified)
   ============================================================
   
   Put-Call Parity (instant expiry, no discounting):
   
       C + K = P + S
   
   Where:
     C = Call premium
     P = Put premium
     S = Spot price
     K = Strike price
   
   Arbitrage exists when parity doesn't hold at best bid/ask:
   
   Strategy A  (Calls too cheap relative to puts + spot):
     C_ask + K < P_bid + S_bid
     → Buy Call (ask), Sell Put (bid), Sell Spot (bid)
     → Profit = (P_bid + S_bid) - (C_ask + K)
     
   Strategy B  (Calls too expensive relative to puts + spot):
     C_bid + K > P_ask + S_ask
     → Sell Call (bid), Buy Put (ask), Buy Spot (ask)
     → Profit = (C_bid + K) - (P_ask + S_ask)

   No Arb:
     Neither strategy yields a positive profit after crossing spreads.
   ============================================================ */

(() => {
  'use strict';

  // ── State ──────────────────────────────────────────────────
  const state = {
    difficulty: 'easy',
    round: 0,
    streak: 0,
    bestTime: null,
    timerStart: null,
    timerInterval: null,
    elapsed: 0,
    currentPuzzle: null,
    selections: { spot: null, call: null, put: null },
  };

  // ── Difficulty configs ─────────────────────────────────────
  // Only controls arb size and no-arb probability.
  // Orderbook spread/depth is randomized the same for all difficulties.
  const DIFFICULTY = {
    easy: { arbMin: 1.50, arbMax: 4.00, noArbChance: 0.25 },
    medium: { arbMin: 0.50, arbMax: 1.50, noArbChance: 0.30 },
    hard: { arbMin: 0.10, arbMax: 0.60, noArbChance: 0.35 },
  };

  const UNDERLYINGS = ['AAPL', 'TSLA', 'NVDA', 'AMZN', 'GOOG', 'MSFT', 'META', 'SPY', 'QQQ', 'AMD'];

  // ── DOM refs ───────────────────────────────────────────────
  const $ = id => document.getElementById(id);

  const dom = {
    landingScreen: $('landing-screen'),
    gameScreen: $('game-screen'),
    btnStart: $('btn-start'),
    btnSubmit: $('btn-submit'),
    btnNoArb: $('btn-noarb'),
    btnSkip: $('btn-skip'),
    btnNext: $('btn-next'),
    timerDisplay: $('timer-display'),
    timerRing: $('timer-ring-progress'),
    timerContainer: $('timer-container'),
    roundNumber: $('round-number'),
    streakCount: $('streak-count'),
    bestTime: $('best-time'),
    paramUnderlying: $('param-underlying'),
    paramStrike: $('param-strike'),
    obSpotRows: $('ob-spot-rows'),
    obCallRows: $('ob-call-rows'),
    obPutRows: $('ob-put-rows'),
    obSpotTitle: $('ob-spot-title'),
    obCallTitle: $('ob-call-title'),
    obPutTitle: $('ob-put-title'),
    obSpotSpread: $('ob-spot-spread'),
    obCallSpread: $('ob-call-spread'),
    obPutSpread: $('ob-put-spread'),
    answerHint: $('answer-hint'),
    resultOverlay: $('result-overlay'),
    resultCard: $('result-card'),
    resultIcon: $('result-icon'),
    resultTitle: $('result-title'),
    resultMessage: $('result-message'),
    resultDetails: $('result-details'),
  };

  // ── Utility ────────────────────────────────────────────────
  const rand = (min, max) => Math.random() * (max - min) + min;
  const randInt = (min, max) => Math.floor(rand(min, max + 1));
  const round2 = v => Math.round(v * 100) / 100;
  const pick = arr => arr[randInt(0, arr.length - 1)];

  function roundToTick(val, tick) {
    return Math.round(val / tick) * tick;
  }

  // ── Orderbook generator (same for all difficulties) ────────
  // Each book gets its own random tick size, spread width, and depth.
  function generateOrderbook(midPrice) {
    // Random tick size from common values
    const tickOptions = [0.05, 0.10, 0.15, 0.20, 0.25];
    const tickSize = pick(tickOptions);

    // Random spread: 2 to 10 ticks wide (wider, more varied)
    const spreadTicks = randInt(2, 10);
    const halfSpread = spreadTicks * tickSize / 2;
    const bestBid = roundToTick(midPrice - halfSpread, tickSize);
    const bestAsk = roundToTick(midPrice + halfSpread, tickSize);

    // 8 depth levels with random gaps between levels (1-3 ticks)
    const levels = 8;
    const bids = [];
    const asks = [];

    let bidLevel = bestBid;
    let askLevel = bestAsk;

    for (let i = 0; i < levels; i++) {
      const bidQty = randInt(5, 80);
      const askQty = randInt(5, 80);
      if (bidLevel > 0) bids.push({ price: round2(bidLevel), qty: bidQty });
      if (askLevel > 0) asks.push({ price: round2(askLevel), qty: askQty });

      // Random gap to next level: 1-3 ticks
      const bidGap = randInt(1, 3) * tickSize;
      const askGap = randInt(1, 3) * tickSize;
      bidLevel = round2(bidLevel - bidGap);
      askLevel = round2(askLevel + askGap);
    }

    return { bids, asks, bestBid: bids[0]?.price, bestAsk: asks[0]?.price };
  }

  // ── Puzzle generator ───────────────────────────────────────
  function generatePuzzle() {
    const config = DIFFICULTY[state.difficulty];
    const underlying = pick(UNDERLYINGS);

    // Random spot price
    const spot = round2(rand(50, 400));

    // Whole-number strike, near ATM
    const strikeOffset = randInt(-20, 20);
    const strike = Math.round(spot) + strikeOffset;

    // Fair option prices via parity: C + K = P + S  →  C - P = S - K
    const intrinsicCall = Math.max(0, spot - strike);
    const timeValue = round2(rand(1, 15));
    const callFair = round2(intrinsicCall + timeValue);
    const putFair = round2(callFair - spot + strike);

    // Make sure put is positive
    const adjustedPutFair = putFair > 0.5 ? putFair : round2(putFair + rand(1, 5));
    const adjustedCallFair = putFair > 0.5 ? callFair : round2(adjustedPutFair + spot - strike);

    // Generate fair orderbooks
    const spotOB = generateOrderbook(spot);
    const callOB = generateOrderbook(adjustedCallFair);
    const putOB = generateOrderbook(adjustedPutFair);

    // Decide: arb or no arb?
    const hasArb = Math.random() >= config.noArbChance;

    if (hasArb) {
      // Embed an arbitrage by shifting the call orderbook
      const arbAmount = round2(rand(config.arbMin, config.arbMax));
      const direction = Math.random() < 0.5 ? 'A' : 'B';

      if (direction === 'A') {
        // Need to overcome the call spread + arb cushion
        const callSpread = callOB.bestAsk - callOB.bestBid;
        const shift = arbAmount + callSpread;
        callOB.bids = callOB.bids.map(l => ({ ...l, price: round2(l.price - shift) }));
        callOB.asks = callOB.asks.map(l => ({ ...l, price: round2(l.price - shift) }));
        callOB.bestBid = callOB.bids[0]?.price;
        callOB.bestAsk = callOB.asks[0]?.price;
      } else {
        const callSpread = callOB.bestAsk - callOB.bestBid;
        const shift = arbAmount + callSpread;
        callOB.bids = callOB.bids.map(l => ({ ...l, price: round2(l.price + shift) }));
        callOB.asks = callOB.asks.map(l => ({ ...l, price: round2(l.price + shift) }));
        callOB.bestBid = callOB.bids[0]?.price;
        callOB.bestAsk = callOB.asks[0]?.price;
      }

      // Calculate actual arbitrage profit
      let arbProfit, correctTrades;

      if (direction === 'A') {
        arbProfit = round2((putOB.bestBid + spotOB.bestBid) - (callOB.bestAsk + strike));
        correctTrades = { spot: 'sell', call: 'buy', put: 'sell' };
      } else {
        arbProfit = round2((callOB.bestBid + strike) - (putOB.bestAsk + spotOB.bestAsk));
        correctTrades = { spot: 'buy', call: 'sell', put: 'buy' };
      }

      // Make sure arb is positive — if not, adjust further
      if (arbProfit <= 0) {
        const extraShift = Math.abs(arbProfit) + round2(rand(config.arbMin, config.arbMax));
        if (direction === 'A') {
          callOB.bids = callOB.bids.map(l => ({ ...l, price: round2(l.price - extraShift) }));
          callOB.asks = callOB.asks.map(l => ({ ...l, price: round2(l.price - extraShift) }));
          callOB.bestBid = callOB.bids[0]?.price;
          callOB.bestAsk = callOB.asks[0]?.price;
          arbProfit = round2((putOB.bestBid + spotOB.bestBid) - (callOB.bestAsk + strike));
        } else {
          callOB.bids = callOB.bids.map(l => ({ ...l, price: round2(l.price + extraShift) }));
          callOB.asks = callOB.asks.map(l => ({ ...l, price: round2(l.price + extraShift) }));
          callOB.bestBid = callOB.bids[0]?.price;
          callOB.bestAsk = callOB.asks[0]?.price;
          arbProfit = round2((callOB.bestBid + strike) - (putOB.bestAsk + spotOB.bestAsk));
        }
      }

      // Filter out any negative-priced levels
      callOB.bids = callOB.bids.filter(l => l.price > 0);
      callOB.asks = callOB.asks.filter(l => l.price > 0);
      if (callOB.bids.length > 0) callOB.bestBid = callOB.bids[0].price;
      if (callOB.asks.length > 0) callOB.bestAsk = callOB.asks[0].price;

      // Recalculate final arb
      if (direction === 'A') {
        arbProfit = round2((putOB.bestBid + spotOB.bestBid) - (callOB.bestAsk + strike));
      } else {
        arbProfit = round2((callOB.bestBid + strike) - (putOB.bestAsk + spotOB.bestAsk));
      }

      return {
        underlying,
        spot: round2(spot),
        strike,
        spotOB, callOB, putOB,
        hasArb: true,
        direction,
        arbProfit,
        correctTrades,
      };
    } else {
      // No arb — orderbooks are already fair (spreads prevent arb)
      // Verify neither direction yields positive profit
      const profitA = round2((putOB.bestBid + spotOB.bestBid) - (callOB.bestAsk + strike));
      const profitB = round2((callOB.bestBid + strike) - (putOB.bestAsk + spotOB.bestAsk));

      // Spreads should naturally prevent arb on fair books, but double-check
      // If by chance one is positive, widen the offending book slightly
      if (profitA > 0) {
        const fix = profitA + 0.25;
        callOB.asks = callOB.asks.map(l => ({ ...l, price: round2(l.price + fix) }));
        callOB.bestAsk = callOB.asks[0]?.price;
      }
      if (profitB > 0) {
        const fix = profitB + 0.25;
        callOB.bids = callOB.bids.map(l => ({ ...l, price: round2(l.price - fix) }));
        callOB.bestBid = callOB.bids[0]?.price;
      }

      return {
        underlying,
        spot: round2(spot),
        strike,
        spotOB, callOB, putOB,
        hasArb: false,
        direction: null,
        arbProfit: 0,
        correctTrades: null,
      };
    }
  }

  // ── Render orderbook ───────────────────────────────────────
  function renderOrderbook(container, ob) {
    container.innerHTML = '';
    const maxLevels = Math.max(ob.bids.length, ob.asks.length);

    for (let i = 0; i < maxLevels; i++) {
      const bid = ob.bids[i];
      const ask = ob.asks[i];
      const row = document.createElement('div');
      row.className = 'ob-row' + (i === 0 ? ' best' : '');

      row.innerHTML = `
        <span class="bid-qty">${bid ? bid.qty : ''}</span>
        <span class="bid-price">${bid ? bid.price.toFixed(2) : ''}</span>
        <span class="ask-price">${ask ? ask.price.toFixed(2) : ''}</span>
        <span class="ask-qty">${ask ? ask.qty : ''}</span>
      `;
      container.appendChild(row);
    }
  }

  // ── Timer ──────────────────────────────────────────────────
  const TIMER_MAX = 60;
  const CIRCUMFERENCE = 2 * Math.PI * 26;

  function startTimer() {
    state.timerStart = performance.now();
    state.elapsed = 0;
    dom.timerContainer.classList.remove('timer-warning', 'timer-danger');

    state.timerInterval = setInterval(() => {
      state.elapsed = (performance.now() - state.timerStart) / 1000;
      dom.timerDisplay.textContent = state.elapsed.toFixed(1) + 's';

      const fraction = Math.min(state.elapsed / TIMER_MAX, 1);
      dom.timerRing.style.strokeDashoffset = (fraction * CIRCUMFERENCE).toString();

      if (state.elapsed > 30) {
        dom.timerContainer.classList.add('timer-danger');
        dom.timerContainer.classList.remove('timer-warning');
      } else if (state.elapsed > 15) {
        dom.timerContainer.classList.add('timer-warning');
        dom.timerContainer.classList.remove('timer-danger');
      }
    }, 50);
  }

  function stopTimer() {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
    return round2(state.elapsed);
  }

  // ── UI: Start round ────────────────────────────────────────
  function startRound() {
    state.round++;
    state.selections = { spot: null, call: null, put: null };
    dom.btnSubmit.disabled = true;

    // Reset toggle buttons
    document.querySelectorAll('.toggle-btn').forEach(btn => {
      btn.classList.remove('active-buy', 'active-sell', 'active-none');
    });

    // Generate puzzle
    const puzzle = generatePuzzle();
    state.currentPuzzle = puzzle;

    // Update params
    dom.paramUnderlying.textContent = puzzle.underlying;
    dom.paramStrike.textContent = '$' + puzzle.strike;

    // Update titles
    dom.obSpotTitle.textContent = puzzle.underlying;
    dom.obCallTitle.textContent = `${puzzle.underlying} $${puzzle.strike} Call`;
    dom.obPutTitle.textContent = `${puzzle.underlying} $${puzzle.strike} Put`;

    // Render orderbooks
    renderOrderbook(dom.obSpotRows, puzzle.spotOB);
    renderOrderbook(dom.obCallRows, puzzle.callOB);
    renderOrderbook(dom.obPutRows, puzzle.putOB);

    // Render spreads
    dom.obSpotSpread.textContent = `Spread: $${round2(puzzle.spotOB.bestAsk - puzzle.spotOB.bestBid).toFixed(2)}`;
    dom.obCallSpread.textContent = `Spread: $${round2(puzzle.callOB.bestAsk - puzzle.callOB.bestBid).toFixed(2)}`;
    dom.obPutSpread.textContent = `Spread: $${round2(puzzle.putOB.bestAsk - puzzle.putOB.bestBid).toFixed(2)}`;

    // Update stats
    dom.roundNumber.textContent = state.round;
    dom.streakCount.textContent = state.streak;
    dom.answerHint.textContent = 'Select your trades below, or click "No Arbitrage" if parity holds.';

    // Show game screen
    dom.landingScreen.classList.add('hidden');
    dom.gameScreen.classList.remove('hidden');
    dom.resultOverlay.classList.add('hidden');

    // Start timer
    startTimer();
  }

  // ── Validate selections ───────────────────────────────────
  function checkSubmitReady() {
    const { spot, call, put } = state.selections;
    const hasTrades = [spot, call, put].some(v => v === 'buy' || v === 'sell');
    dom.btnSubmit.disabled = !hasTrades;
  }

  // ── Submit arb answer ─────────────────────────────────────
  function submitAnswer(skipped = false) {
    const time = stopTimer();
    const puzzle = state.currentPuzzle;

    let isCorrect = false;
    let resultClass = 'skipped';

    if (!skipped) {
      if (puzzle.hasArb) {
        // There IS an arb — check if trades match
        const correct = puzzle.correctTrades;
        const { spot, call, put } = state.selections;
        isCorrect = (
          spot === correct.spot &&
          call === correct.call &&
          put === correct.put
        );
      } else {
        // There's no arb but user submitted trades — incorrect
        isCorrect = false;
      }
      resultClass = isCorrect ? 'correct' : 'incorrect';
    }

    updateStreak(isCorrect, time);
    showResult(resultClass, time, puzzle);
  }

  // ── Submit "No Arbitrage" ─────────────────────────────────
  function submitNoArb() {
    const time = stopTimer();
    const puzzle = state.currentPuzzle;

    const isCorrect = !puzzle.hasArb; // correct if there truly is no arb
    const resultClass = isCorrect ? 'correct' : 'incorrect';

    updateStreak(isCorrect, time);
    showResult(resultClass, time, puzzle);
  }

  // ── Update streak ─────────────────────────────────────────
  function updateStreak(isCorrect, time) {
    if (isCorrect) {
      state.streak++;
      if (state.bestTime === null || time < state.bestTime) {
        state.bestTime = time;
        dom.bestTime.textContent = time.toFixed(1) + 's';
      }
    } else {
      state.streak = 0;
    }
    dom.streakCount.textContent = state.streak;
  }

  // ── Show result modal ──────────────────────────────────────
  function showResult(resultClass, time, puzzle) {
    dom.resultCard.className = 'result-card ' + resultClass;

    if (resultClass === 'correct') {
      dom.resultIcon.textContent = '🎯';
      dom.resultTitle.textContent = 'Correct!';
      if (puzzle.hasArb) {
        dom.resultMessage.textContent = `You spotted the arb in ${time.toFixed(1)}s. Nice work!`;
      } else {
        dom.resultMessage.textContent = `No arb — and you nailed it in ${time.toFixed(1)}s!`;
      }
    } else if (resultClass === 'incorrect') {
      dom.resultIcon.textContent = '❌';
      dom.resultTitle.textContent = 'Not Quite';
      if (puzzle.hasArb) {
        dom.resultMessage.textContent = 'There was an arb. Review the correct strategy below.';
      } else {
        dom.resultMessage.textContent = 'There was actually no arbitrage in this round.';
      }
    } else {
      dom.resultIcon.textContent = '💡';
      dom.resultTitle.textContent = 'Solution';
      dom.resultMessage.textContent = puzzle.hasArb ? 'Here\'s the arbitrage:' : 'No arbitrage existed.';
    }

    if (puzzle.hasArb) {
      const spotAction = puzzle.correctTrades.spot === 'buy' ? 'Buy' : 'Sell';
      const callAction = puzzle.correctTrades.call === 'buy' ? 'Buy' : 'Sell';
      const putAction = puzzle.correctTrades.put === 'buy' ? 'Buy' : 'Sell';

      const spotPrice = puzzle.correctTrades.spot === 'buy'
        ? puzzle.spotOB.bestAsk : puzzle.spotOB.bestBid;
      const callPrice = puzzle.correctTrades.call === 'buy'
        ? puzzle.callOB.bestAsk : puzzle.callOB.bestBid;
      const putPrice = puzzle.correctTrades.put === 'buy'
        ? puzzle.putOB.bestAsk : puzzle.putOB.bestBid;

      let parityLeft, parityRight, parityExplain;
      if (puzzle.direction === 'A') {
        parityLeft = `C_ask + K = ${callPrice.toFixed(2)} + ${puzzle.strike} = ${round2(callPrice + puzzle.strike).toFixed(2)}`;
        parityRight = `P_bid + S_bid = ${putPrice.toFixed(2)} + ${spotPrice.toFixed(2)} = ${round2(putPrice + spotPrice).toFixed(2)}`;
        parityExplain = 'C + K < P + S → Buy Call, Sell Put, Sell Spot';
      } else {
        parityLeft = `C_bid + K = ${callPrice.toFixed(2)} + ${puzzle.strike} = ${round2(callPrice + puzzle.strike).toFixed(2)}`;
        parityRight = `P_ask + S_ask = ${putPrice.toFixed(2)} + ${spotPrice.toFixed(2)} = ${round2(putPrice + spotPrice).toFixed(2)}`;
        parityExplain = 'C + K > P + S → Sell Call, Buy Put, Buy Spot';
      }

      dom.resultDetails.innerHTML = `
        <div class="detail-row">
          <span class="detail-label">Check</span>
          <span class="detail-value" style="font-size:0.75rem">${parityExplain}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Left side</span>
          <span class="detail-value" style="font-size:0.78rem">${parityLeft}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Right side</span>
          <span class="detail-value" style="font-size:0.78rem">${parityRight}</span>
        </div>
        <div class="detail-row" style="margin-top:8px; padding-top:8px; border-top:1px solid var(--border)">
          <span class="detail-label">Spot</span>
          <span class="detail-value ${puzzle.correctTrades.spot === 'buy' ? 'green' : 'red'}">${spotAction} @ $${spotPrice.toFixed(2)}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Call</span>
          <span class="detail-value ${puzzle.correctTrades.call === 'buy' ? 'green' : 'red'}">${callAction} @ $${callPrice.toFixed(2)}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Put</span>
          <span class="detail-value ${puzzle.correctTrades.put === 'buy' ? 'green' : 'red'}">${putAction} @ $${putPrice.toFixed(2)}</span>
        </div>
        <div class="detail-row" style="margin-top:8px; padding-top:8px; border-top:1px solid var(--border)">
          <span class="detail-label">Arb Profit</span>
          <span class="detail-value green">$${puzzle.arbProfit.toFixed(2)}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Time</span>
          <span class="detail-value">${time.toFixed(1)}s</span>
        </div>
      `;
    } else {
      // No arb — show the parity check that confirms it
      const leftA = round2(puzzle.callOB.bestAsk + puzzle.strike).toFixed(2);
      const rightA = round2(puzzle.putOB.bestBid + puzzle.spotOB.bestBid).toFixed(2);
      const profitA = round2(parseFloat(rightA) - parseFloat(leftA)).toFixed(2);

      const leftB = round2(puzzle.callOB.bestBid + puzzle.strike).toFixed(2);
      const rightB = round2(puzzle.putOB.bestAsk + puzzle.spotOB.bestAsk).toFixed(2);
      const profitB = round2(parseFloat(leftB) - parseFloat(rightB)).toFixed(2);

      dom.resultDetails.innerHTML = `
        <div class="detail-row">
          <span class="detail-label">Result</span>
          <span class="detail-value" style="color:var(--yellow)">No Arbitrage</span>
        </div>
        <div class="detail-row" style="margin-top:8px; padding-top:8px; border-top:1px solid var(--border)">
          <span class="detail-label">Strategy A</span>
          <span class="detail-value" style="font-size:0.75rem">Buy C + Sell P + Sell S</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">C_ask + K</span>
          <span class="detail-value" style="font-size:0.78rem">${puzzle.callOB.bestAsk.toFixed(2)} + ${puzzle.strike} = ${leftA}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">P_bid + S_bid</span>
          <span class="detail-value" style="font-size:0.78rem">${puzzle.putOB.bestBid.toFixed(2)} + ${puzzle.spotOB.bestBid.toFixed(2)} = ${rightA}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Profit A</span>
          <span class="detail-value red">$${profitA} (no arb)</span>
        </div>
        <div class="detail-row" style="margin-top:8px; padding-top:8px; border-top:1px solid var(--border)">
          <span class="detail-label">Strategy B</span>
          <span class="detail-value" style="font-size:0.75rem">Sell C + Buy P + Buy S</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">C_bid + K</span>
          <span class="detail-value" style="font-size:0.78rem">${puzzle.callOB.bestBid.toFixed(2)} + ${puzzle.strike} = ${leftB}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">P_ask + S_ask</span>
          <span class="detail-value" style="font-size:0.78rem">${puzzle.putOB.bestAsk.toFixed(2)} + ${puzzle.spotOB.bestAsk.toFixed(2)} = ${rightB}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Profit B</span>
          <span class="detail-value red">$${profitB} (no arb)</span>
        </div>
        <div class="detail-row" style="margin-top:8px; padding-top:8px; border-top:1px solid var(--border)">
          <span class="detail-label">Time</span>
          <span class="detail-value">${time.toFixed(1)}s</span>
        </div>
      `;
    }

    dom.resultOverlay.classList.remove('hidden');
  }

  // ── Toggle buttons ─────────────────────────────────────────
  function setupToggle(groupId, instrument) {
    const group = $(groupId);
    const buttons = group.querySelectorAll('.toggle-btn');

    buttons.forEach(btn => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;

        buttons.forEach(b => b.classList.remove('active-buy', 'active-sell', 'active-none'));

        if (action === 'buy') {
          btn.classList.add('active-buy');
          state.selections[instrument] = 'buy';
        } else if (action === 'sell') {
          btn.classList.add('active-sell');
          state.selections[instrument] = 'sell';
        } else {
          btn.classList.add('active-none');
          state.selections[instrument] = null;
        }

        checkSubmitReady();
      });
    });
  }

  // ── Difficulty buttons ─────────────────────────────────────
  function setupDifficulty() {
    document.querySelectorAll('.diff-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.diff-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.difficulty = btn.dataset.diff;
      });
    });
  }

  // ── Keyboard shortcut ─────────────────────────────────────
  function setupKeyboard() {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !dom.gameScreen.classList.contains('hidden')) {
        if (!dom.resultOverlay.classList.contains('hidden')) {
          startRound();
        } else if (!dom.btnSubmit.disabled) {
          submitAnswer();
        }
      }
    });
  }

  // ── Init ───────────────────────────────────────────────────
  function init() {
    setupToggle('toggle-spot', 'spot');
    setupToggle('toggle-call', 'call');
    setupToggle('toggle-put', 'put');
    setupDifficulty();
    setupKeyboard();

    dom.btnStart.addEventListener('click', startRound);
    dom.btnSubmit.addEventListener('click', () => submitAnswer(false));
    dom.btnNoArb.addEventListener('click', submitNoArb);
    dom.btnSkip.addEventListener('click', () => submitAnswer(true));
    dom.btnNext.addEventListener('click', startRound);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
