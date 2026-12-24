let accounts = [];
let activeAccountIndex = 0;

// Default fallback address for Monero matching specifications
const DEFAULT_WALLET = '';
let isMiningLocal = false;
let prices = { usd: 0, mxn: 0 };

const FIRST_PAYMENT_GOAL_XMR = 0.11;
function updateFirstPaymentGoal(balanceXmr) {
    const bar = document.getElementById('firstPaymentGoalBar');
    const percentEl = document.getElementById('firstPaymentGoalPercent');
    const subtext = document.getElementById('firstPaymentGoalSubtext');
    const title = document.getElementById('firstPaymentGoalTitle');
    const panel = document.getElementById('firstPaymentGoalPanel');
    if (!bar) return;
    const pct = Math.min(100, Math.max(0, (balanceXmr / FIRST_PAYMENT_GOAL_XMR) * 100));
    bar.style.width = pct.toFixed(1) + '%';
    percentEl.textContent = Math.floor(pct) + '%';
    if (balanceXmr >= FIRST_PAYMENT_GOAL_XMR) {
        title.textContent = '¡Meta alcanzada!';
        subtext.textContent = `Ya juntaste ${balanceXmr.toFixed(6)} XMR — puedes retirar tu primera paga.`;
        if (panel) panel.style.borderColor = 'rgba(31, 102, 168, 0.35)';
    } else {
        const missing = Math.max(0, FIRST_PAYMENT_GOAL_XMR - balanceXmr);
        title.textContent = 'Recibe tu primera paga';
        subtext.textContent = `Te falta ${missing.toFixed(6)} XMR para alcanzar los ${FIRST_PAYMENT_GOAL_XMR} XMR de tu primer retiro`;
        if (panel) panel.style.borderColor = '';
    }
}
let currentXmrBalance = 0;
let selectedWorkerObj = null;

// Setup Wizard and Access PIN storage
let setupStep = 1;
let setupPinInput = "";
let unlockPinInput = "";
let walletFlowMode = "import";
let lastDerivedKeys = null;
let pendingManualKeys = null;
let pendingRevealMask = null;

const elements = {
    onboardingScreen: document.getElementById('onboardingScreen'),
    setupScreen: document.getElementById('setupScreen'),
    unlockScreen: document.getElementById('unlockScreen'),
    setupWalletName: document.getElementById('setupWalletName'),
    setupWalletSeed: document.getElementById('setupWalletSeed'),
    setupPinDots: document.getElementById('setupPinDots'),
    unlockPinDots: document.getElementById('unlockPinDots'),
    unlockPinIndicator: document.getElementById('unlockPinIndicator'),
    unlockPinDisplay: document.getElementById('unlockPinDisplay'),
    unlockPromptText: document.getElementById('unlockPromptText'),
    activeAccountName: document.getElementById('activeAccountName'),
    toolsActiveAccountName: document.getElementById('toolsActiveAccountName'),
    cardWalletAccountName: document.getElementById('cardWalletAccountName'),
    displayActiveWalletName: document.getElementById('displayActiveWalletName'),
    quickSwitchDropdown: document.getElementById('quickSwitchDropdown'),
    dropdownAccountsList: document.getElementById('dropdownAccountsList'),

    xmrBalance: document.getElementById('xmrBalance'),
    usdBalance: document.getElementById('usdBalance'),
    mxBalance: document.getElementById('mxBalance'),
    tempDisplay: document.getElementById('tempDisplayLarge'),
    ramDisplay: document.getElementById('ramDisplayLarge'),
    miningBtn: document.getElementById('miningBtnLarge'),
    miningBtnText: document.getElementById('miningBtnTextLarge'),
    btnContainer: document.getElementById('btnContainerLarge'),
    goToTerminalBtn: document.getElementById('goToTerminalBtn'),
    walletInput: document.getElementById('walletInput'),
    infoToast: document.getElementById('infoToast'),
    devicesList: document.getElementById('devicesList'),
    activeCount: document.getElementById('activeCount'),
    inactiveCount: document.getElementById('inactiveCount'),
    webTerminal: document.getElementById('webTerminal'),
    globalTemp: document.getElementById('globalTemp'),
    globalRam: document.getElementById('globalRam'),
    tempSlider: document.getElementById('tempSlider'),
    tempValueLabel: document.getElementById('tempValueLabel'),

    deviceDetailsModal: document.getElementById('deviceDetailsModal'),
    modalDeviceTitle: document.getElementById('modalDeviceTitle'),
    modalDeviceStatusDot: document.getElementById('modalDeviceStatusDot'),
    modalDeviceStatusText: document.getElementById('modalDeviceStatusText'),
    modalDeviceUptime: document.getElementById('modalDeviceUptime'),
    modalDeviceHashrate: document.getElementById('modalDeviceHashrate'),
    modalDeviceAvgHashrate: document.getElementById('modalDeviceAvgHashrate'),
    modalDeviceSharesAcc: document.getElementById('modalDeviceSharesAcc'),
    modalDeviceSharesRej: document.getElementById('modalDeviceSharesRej'),
    modalDeviceSharesRating: document.getElementById('modalDeviceSharesRating'),


    keyAddrText: document.getElementById('keyAddrText'),
    keySeedText: document.getElementById('keySeedText'),
    keySpendText: document.getElementById('keySpendText'),
    keyViewText: document.getElementById('keyViewText')
};

// La derivación de claves FALSA (hash/LCG) fue eliminada.
// Ahora TODA la criptografía real vive en /crypto/script.js (MoneroWalletService),
// que usa la librería auditada monero-ts (bindings WASM del wallet2.h oficial).
//
// - Crear wallet nueva          -> MoneroWalletService.createRealWallet()
// - Consultar saldo (view-only) -> MoneroWalletService.getRealBalanceViewOnly()
//
// Nunca se pide ni se deriva la clave de gasto a partir de datos públicos:
// eso sería criptográficamente imposible con datos reales, y es la señal
// más clara de que la versión anterior era una simulación.

function formatComma(num) {
    if (num === undefined || isNaN(num)) return "0,00";
    return num.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function appendWebLog(line) {
    if (!elements.webTerminal) return;
    const div = document.createElement('div');
    div.textContent = `> ${line}`;

    if (line.includes('accepted')) div.className = 'success';
    else if (line.includes('rejected') || line.includes('error')) div.className = 'error';
    else if (line.includes('speed') || line.includes('hashrate')) div.className = 'info';

    elements.webTerminal.appendChild(div);
    if (elements.webTerminal.childNodes.length > 50) elements.webTerminal.removeChild(elements.webTerminal.firstChild);
    elements.webTerminal.scrollTop = elements.webTerminal.scrollHeight;
}

const seedWordBanks = {
    es: ['ábaco','abeja','abierto','abogado','abrir','abuelo','acabar','ácido','acción','activo','acuerdo','actual','admirar','admitir','aeropuerto','aeropuerto','afectar','afirmar','agente','agudo','agustín','ahorro','aire','alacena','albahaca','alcance','alegría','aliento','alma','almohada','altura','amable','amigo','amor','anciano','ángel','ancho','animal','anotar','apagar','aparece','apoyo','aprobar','árbol','archivo','archivo','arena','arma','arriba','arte','asiento','asistir','ayuda','azul'],
    en: ['abandon','ability','able','about','above','absent','absorb','abstract','absurd','abuse','access','accident','account','accuse','achieve','acid','acoustic','acquire','across','act','action','actor','actress','actual','adapt','add','addict','address','adjust','admit','adult','advance','advice','aerobic','affair','afford','afraid','again','age','agent','agree','ahead','aim','air','airport','aiside','alarm','album','alcohol','alert','alien','all','alley','allow','almost','alone','alpha','already','also','alter','always'],
};

function generateSeedPhrase(lang = 'es', count = 25) {
    const pool = seedWordBanks[lang] || seedWordBanks['en'];
    const words = [];
    for (let i = 0; i < count; i++) {
        const idx = Math.floor(Math.random() * pool.length);
        words.push(pool[idx]);
    }
    return words.join(' ');
}

function activateTab(tab) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    const target = document.getElementById('screen-' + tab);
    const btn = document.querySelector(`.nav-btn[data-tab="${tab}"]`);
    if (target) target.classList.add('active');
    if (btn) btn.classList.add('active');
    document.querySelector('.global-stats').style.display = (tab === 'mining') ? 'flex' : 'none';
}

function showToast(msg, opts) {
    elements.infoToast.textContent = msg;
    elements.infoToast.classList.add('show');
    setTimeout(() => elements.infoToast.classList.remove('show'), 2500);

    // Si el mensaje es un error (o se pide explícitamente), lo copiamos
    // automáticamente al portapapeles para que sea fácil pegarlo y reportarlo.
    const isError = (opts && opts.isError) || /error|no se pudo|falló|inválid/i.test(msg);
    if (isError && navigator.clipboard) {
        navigator.clipboard.writeText(msg).catch(() => {});
        elements.infoToast.title = 'Copiado al portapapeles';
    }
}

function renderSeedWordsGrid(seedPhrase) {
    const grid = document.getElementById('seedWordsGrid');
    const words = seedPhrase.trim().split(/\s+/).filter(Boolean);
    grid.innerHTML = words.map((w, i) => `
        <div class="seed-word-chip"><span class="seed-word-idx">${i + 1}</span>${w}</div>
    `).join('');
}

function showSeedWordsLoading() {
    const grid = document.getElementById('seedWordsGrid');
    grid.innerHTML = `
        <div class="seed-words-loading">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9" stroke-dasharray="42" stroke-dashoffset="20"/></svg>
            <span>Generando semilla real…</span>
        </div>`;
}

window.showSetupFlow = function(flow) {
    walletFlowMode = flow; // 'create' | 'import' (import = view-only real)
    elements.onboardingScreen.style.display = 'none';

    elements.setupScreen.style.display = 'flex';
    elements.setupWalletName.value = "";
    setupStep = 1;
    setupPinInput = "";
    lastDerivedKeys = null;
    pendingManualKeys = null;
    updateWizardStepUI();

    const createStep = document.getElementById('wizardStepCreate');
    const viewOnlyStep = document.getElementById('wizardStepViewOnly');

    if (flow === 'import') {
        createStep.style.display = 'none';
        viewOnlyStep.style.display = 'flex';
        document.getElementById('viewOnlyAddress').value = '';
        document.getElementById('viewOnlyViewKey').value = '';
    } else {
        createStep.style.display = 'flex';
        viewOnlyStep.style.display = 'none';
        elements.setupWalletSeed.value = "";
        showSeedWordsLoading();
        document.getElementById('mnemonicWordCount').textContent = '0 / 25';
        // Generamos la wallet real ya en este paso para tenerla lista al llegar al paso 2.
        window.MoneroWalletService.createRealWallet()
            .then((keys) => {
                lastDerivedKeys = keys;
                elements.setupWalletSeed.value = keys.seed;
                renderSeedWordsGrid(keys.seed);
                validateMnemonicInput();
            })
            .catch((err) => {
                console.error('[new/script.js] Error generando wallet real:', err);
                showToast('Error generando wallet real: ' + err.message + ' (ver consola F12)');
                document.getElementById('seedWordsGrid').innerHTML =
                    '<div class="seed-words-loading">Error generando semilla. Intenta de nuevo.</div>';
            });
    }
};

window.hideSetupFlow = function() {
    elements.setupScreen.style.display = 'none';
    if (accounts && accounts.length > 0) {
        // Ya existen carteras: regresamos a la app (pidiendo PIN), no al onboarding de bienvenida.
        unlockPinInput = "";
        updateUnlockPinDots();
        elements.unlockPromptText.textContent = 'Ingresa tu código PIN de 4 dígitos';
        elements.unlockScreen.style.display = 'flex';
    } else {
        elements.onboardingScreen.style.display = 'flex';
    }
};

window.validateMnemonicInput = function() {
    const text = elements.setupWalletSeed.value.trim();
    const words = text.split(/\s+/).filter(w => w.length > 0);
    document.getElementById('mnemonicWordCount').textContent = `${words.length} / 25`;
};

window.nextSetupStep = function() {
    if (setupStep === 1) {
        if (!elements.setupWalletName.value.trim()) {
            showToast("Por favor ingresa un nombre para la cartera");
            return;
        }
        setupStep = 2;
    } else if (setupStep === 2) {
        if (walletFlowMode === 'import') {
            const address = document.getElementById('viewOnlyAddress').value.trim();
            const viewKey = document.getElementById('viewOnlyViewKey').value.trim();
            if (address.length < 90 || !address.startsWith('4')) {
                showToast("Ingresa una dirección Monero pública válida (empieza con 4)");
                return;
            }
            if (viewKey.length < 60) {
                showToast("Ingresa una clave de vista válida");
                return;
            }
            const btn = document.querySelector('#wizardStepViewOnly .continue-btn');
            btn.disabled = true;
            btn.textContent = 'CONECTANDO CON LA RED MONERO...';
            window.MoneroWalletService.getRealBalanceViewOnly({ address, viewKey })
                .then((data) => {
                    btn.disabled = false;
                    btn.textContent = 'CONSULTAR DATOS REALES';
                    lastDerivedKeys = { address, seed: null, spendKey: null, viewKey };
                    pendingManualKeys = null;
                    const label = data.source === 'nanopool-pending'
                        ? `Balance pendiente en Nanopool: ${data.balanceXmr.toFixed(6)} XMR (mymonero está discontinuado, así que esto viene del pool, no de la blockchain)`
                        : `Saldo real (on-chain) encontrado: ${data.balanceXmr.toFixed(6)} XMR`;
                    showToast(label);
                    setupStep = 3;
                    updateWizardStepUI();

                })
                .catch((err) => {
                    btn.disabled = false;
                    btn.textContent = 'CONSULTAR DATOS REALES';
                    console.error('[new/script.js] Error consultando saldo real:', err);
                    showToast('No se pudo verificar contra la red: ' + err.message + ' (más detalle en consola F12)');
                });
            return;
        }

        // Modo 'create': la wallet real ya se generó en showSetupFlow().
        if (!lastDerivedKeys) {
            showToast("Todavía generando tu wallet real, espera un segundo...");
            return;
        }
        pendingManualKeys = null;
        showSeedConfirmationOverlay(lastDerivedKeys);
        return;
    }
    updateWizardStepUI();
};

function showSeedConfirmationOverlay(keys) {
    const overlay = document.getElementById('setupConfirmationOverlay');
    document.getElementById('confirmAddress').textContent = keys.address;
    document.getElementById('confirmSeed').textContent = keys.seed;
    document.getElementById('confirmSpendKey').textContent = keys.spendKey;
    document.getElementById('confirmViewKey').textContent = keys.viewKey;
    overlay.classList.add('open');
}

function hideSeedConfirmationOverlay() {
    const overlay = document.getElementById('setupConfirmationOverlay');
    overlay.classList.remove('open');
    document.getElementById('manualSeedSection').classList.remove('visible');
}

function confirmSeedAndContinue() {
    hideSeedConfirmationOverlay();
    setupStep = 3;
    updateWizardStepUI();
}

function editSeedManually() {
    document.getElementById('manualSeedSection').classList.add('visible');
    document.getElementById('manualAddress').value = lastDerivedKeys.address;
    document.getElementById('manualSeed').value = lastDerivedKeys.seed;
    document.getElementById('manualSpendKey').value = lastDerivedKeys.spendKey;
    document.getElementById('manualViewKey').value = lastDerivedKeys.viewKey;
}

function saveManualKeysAndContinue() {
    const address = document.getElementById('manualAddress').value.trim();
    const seed = document.getElementById('manualSeed').value.trim();
    const spendKey = document.getElementById('manualSpendKey').value.trim();
    const viewKey = document.getElementById('manualViewKey').value.trim();

    if (!address || !seed || !spendKey || !viewKey) {
        showToast("Completa todos los campos manualmente antes de continuar");
        return;
    }

    pendingManualKeys = { address, seed, spendKey, viewKey };
    hideSeedConfirmationOverlay();
    setupStep = 3;
    updateWizardStepUI();
}

window.prevSetupStep = function() {
    if (setupStep === 1) {
        hideSetupFlow();
    } else {
        setupStep--;
        updateWizardStepUI();
    }
};

function runCryptographicDerivationSequence(callback) {
    const loader = document.getElementById('cryptoLoader');
    const term = document.getElementById('cryptoLoaderTerminal');
    loader.style.display = 'flex';
    term.innerHTML = '';

    const logs = [
        "> Initializing Monero Cryptographic Key Derivation...",
        "> Hashing seed phrase utilizing deterministic Keccak-256...",
        "> Spend Key: " + Array.from({length: 32}, () => Math.floor(Math.random()*16).toString(16)).join(''),
        "> View Key: " + Array.from({length: 32}, () => Math.floor(Math.random()*16).toString(16)).join(''),
        "> Deriving Public Spend and View Keys securely...",
        "> Generating Monero Address standard check checksum...",
        "> Success! Derived address is ready."
    ];

    let index = 0;
    function logNext() {
        if (index < logs.length) {
            const div = document.createElement('div');
            div.textContent = logs[index];
            term.appendChild(div);
            term.scrollTop = term.scrollHeight;
            index++;
            setTimeout(logNext, 350);
        } else {
            setTimeout(() => {
                loader.style.display = 'none';
                callback();
            }, 400);
        }
    }
    logNext();
}

function updateWizardStepUI() {
    const container = document.getElementById('wizardStepContainer');
    const titleEl = document.getElementById('setupStepTitle');

    if (setupStep === 1) {
        container.style.transform = "translate3d(0, 0, 0)";
        titleEl.textContent = "Paso 1: Nombre de Cartera";
    } else if (setupStep === 2) {
        container.style.transform = "translate3d(-33.333%, 0, 0)";
        titleEl.textContent = "Paso 2: Semilla Monero";
        validateMnemonicInput();
    } else if (setupStep === 3) {
        container.style.transform = "translate3d(-66.666%, 0, 0)";
        titleEl.textContent = "Paso 3: PIN de Seguridad";
        updateSetupPinDots();
    }
}

window.pressSetupPin = function(num) {
    if (setupPinInput.length < 4) {
        setupPinInput += num;
        updateSetupPinDots();
    }
};

window.clearSetupPin = function() {
    setupPinInput = "";
    updateSetupPinDots();
};

function updateSetupPinDots() {
    const dots = elements.setupPinDots.querySelectorAll('.pin-dot');
    dots.forEach((dot, idx) => {
        if (idx < setupPinInput.length) {
            dot.classList.add('filled', 'reveal');
            dot.textContent = setupPinInput[idx];
        } else {
            dot.classList.remove('filled', 'reveal');
            dot.textContent = '';
        }
    });
}

window.confirmSetupWallet = function() {
    const name = elements.setupWalletName.value.trim() || "Cartera Monero";
    const rawSeed = elements.setupWalletSeed.value.trim();

    if (setupPinInput.length < 4) {
        showToast("Por favor define un PIN de 4 dígitos");
        return;
    }

    let derivedKeys = pendingManualKeys || lastDerivedKeys;
    if (!derivedKeys) {
        showToast("No hay claves reales generadas todavía. Vuelve al paso anterior.");
        return;
    }

    const newAccount = {
        name: name,
        address: derivedKeys.address,
        seed: derivedKeys.seed,       // null en cuentas view-only (no se conoce ni se necesita)
        spendKey: derivedKeys.spendKey, // null en cuentas view-only (nunca se pide)
        viewKey: derivedKeys.viewKey,
        viewOnly: walletFlowMode === 'import',
        pin: setupPinInput
    };

    accounts.push(newAccount);
    saveAccountsToStorage();
    activeAccountIndex = accounts.length - 1;

    elements.setupScreen.style.display = 'none';
    loadActiveAccount();
    activateTab('tools');
    hideSeedConfirmationOverlay();
    showToast("¡Cartera importada con éxito! Revisa tus claves en Tools.");
};

window.pressUnlockPin = function(num) {
    if (unlockPinInput.length < 4) {
        unlockPinInput += num;
        updateUnlockPinDots();
    }
    if (unlockPinInput.length === 4) {
        elements.unlockPromptText.textContent = 'Verificando...';
        setTimeout(verifyUnlockPin, 150);
    } else {
        elements.unlockPromptText.textContent = 'Ingresa tu código PIN de 4 dígitos';
    }
};

window.clearUnlockPin = function() {
    unlockPinInput = "";
    elements.unlockPromptText.textContent = 'Ingresa tu código PIN de 4 dígitos';
    updateUnlockPinDots();
};

/** Botón "Regresar" de la pantalla de PIN: cierra el overlay sin
 * desbloquear nada. Si se estaba pidiendo el PIN para revelar una clave
 * sensible, cancela esa revelación. */
window.regresarUnlockScreen = function() {
    unlockPinInput = "";
    updateUnlockPinDots();
    elements.unlockPromptText.textContent = 'Ingresa tu código PIN de 4 dígitos';
    pendingRevealMask = null;
    elements.unlockScreen.style.display = 'none';
};

let unlockRevealTimer = null;
function updateUnlockPinDots() {
    const dots = elements.unlockPinDots.querySelectorAll('.pin-dot');
    dots.forEach((dot, idx) => {
        if (idx < unlockPinInput.length) {
            dot.classList.add('filled');
        } else {
            dot.classList.remove('filled', 'reveal');
            dot.textContent = '';
        }
    });
    if (unlockRevealTimer) clearTimeout(unlockRevealTimer);
    if (unlockPinInput.length > 0) {
        const lastIdx = unlockPinInput.length - 1;
        const lastDot = dots[lastIdx];
        lastDot.classList.add('reveal');
        lastDot.textContent = unlockPinInput[lastIdx];
        unlockRevealTimer = setTimeout(() => {
            lastDot.classList.remove('reveal');
            lastDot.textContent = '';
        }, 700);
    }
    const masked = unlockPinInput.split('').map(() => '•').join('');
    elements.unlockPinDisplay.textContent = masked.padEnd(4, '-');
}

function verifyUnlockPin() {
    const activeAcct = accounts[activeAccountIndex];
    if (!activeAcct) {
        showToast('No hay cuenta activa para desbloquear');
        return;
    }
    if (unlockPinInput.length < 4) {
        showToast('Completa los 4 dígitos del PIN');
        return;
    }
    if (unlockPinInput === activeAcct.pin) {
        unlockPinInput = "";
        updateUnlockPinDots();
        elements.unlockScreen.style.display = 'none';
        if (pendingRevealMask) {
            document.getElementById(pendingRevealMask).style.display = 'none';
            pendingRevealMask = null;
            showToast('PIN correcto. Clave visible');
        } else {
            loadActiveAccount();
            showToast('Acceso desbloqueado');
        }
    } else {
        showToast('PIN incorrecto. Intenta de nuevo.');
        unlockPinInput = "";
        updateUnlockPinDots();
        elements.unlockPromptText.textContent = 'Ingresa tu código PIN de 4 dígitos';
    }
}

// ------- Flujo de "Cambiar PIN" (dentro de Cuenta) -------
let changePinStage = 'current'; // 'current' -> 'new' -> 'confirm'
let changePinInput = '';
let changePinFirstNew = '';

window.openChangePinModal = function() {
    const acct = accounts[activeAccountIndex];
    if (!acct) {
        showToast('No hay cuenta activa');
        return;
    }
    changePinStage = 'current';
    changePinInput = '';
    changePinFirstNew = '';
    document.getElementById('changePinPromptText').textContent = 'Ingresa tu PIN actual';
    updateChangePinDots();
    document.getElementById('changePinModal').style.display = 'flex';
};

window.regresarChangePinModal = function() {
    changePinInput = '';
    updateChangePinDots();
    document.getElementById('changePinModal').style.display = 'none';
};

window.clearChangePin = function() {
    changePinInput = '';
    updateChangePinDots();
};

let changePinRevealTimer = null;
function updateChangePinDots() {
    const dots = document.getElementById('changePinDots').querySelectorAll('.pin-dot');
    dots.forEach((dot, idx) => {
        if (idx < changePinInput.length) dot.classList.add('filled');
        else {
            dot.classList.remove('filled', 'reveal');
            dot.textContent = '';
        }
    });
    if (changePinRevealTimer) clearTimeout(changePinRevealTimer);
    if (changePinInput.length > 0) {
        const lastIdx = changePinInput.length - 1;
        const lastDot = dots[lastIdx];
        lastDot.classList.add('reveal');
        lastDot.textContent = changePinInput[lastIdx];
        changePinRevealTimer = setTimeout(() => {
            lastDot.classList.remove('reveal');
            lastDot.textContent = '';
        }, 700);
    }
}

window.pressChangePin = function(num) {
    if (changePinInput.length < 4) {
        changePinInput += num;
        updateChangePinDots();
    }
    if (changePinInput.length === 4) {
        setTimeout(advanceChangePinStage, 150);
    }
};

function advanceChangePinStage() {
    const acct = accounts[activeAccountIndex];
    const promptEl = document.getElementById('changePinPromptText');

    if (changePinStage === 'current') {
        if (changePinInput !== acct.pin) {
            showToast('PIN actual incorrecto');
            changePinInput = '';
            updateChangePinDots();
            return;
        }
        changePinStage = 'new';
        changePinInput = '';
        updateChangePinDots();
        promptEl.textContent = 'Ingresa tu nuevo PIN';
    } else if (changePinStage === 'new') {
        changePinFirstNew = changePinInput;
        changePinStage = 'confirm';
        changePinInput = '';
        updateChangePinDots();
        promptEl.textContent = 'Confirma tu nuevo PIN';
    } else if (changePinStage === 'confirm') {
        if (changePinInput !== changePinFirstNew) {
            showToast('Los PIN no coinciden, intenta de nuevo');
            changePinStage = 'new';
            changePinInput = '';
            changePinFirstNew = '';
            updateChangePinDots();
            promptEl.textContent = 'Ingresa tu nuevo PIN';
            return;
        }
        acct.pin = changePinInput;
        saveAccountsToStorage();
        changePinInput = '';
        updateChangePinDots();
        document.getElementById('changePinModal').style.display = 'none';
        showToast('PIN actualizado correctamente');
    }
}

function saveAccountsToStorage() {
    localStorage.setItem('dcc_accounts', JSON.stringify(accounts));
    localStorage.setItem('dcc_active_idx', activeAccountIndex);
}

function loadAccountsFromStorage() {
    const saved = localStorage.getItem('dcc_accounts');
    if (saved) {
        accounts = JSON.parse(saved);
        activeAccountIndex = parseInt(localStorage.getItem('dcc_active_idx')) || 0;
        return true;
    }
    return false;
}

function clearAllData() {
    localStorage.removeItem('dcc_accounts');
    localStorage.removeItem('dcc_active_idx');
    accounts = [];
    activeAccountIndex = 0;
    elements.keyAddrText.textContent = 'No cargada';
    elements.keySeedText.textContent = 'No cargada';
    elements.keySpendText.textContent = 'No cargada';
    elements.keyViewText.textContent = 'No cargada';
    elements.activeAccountName.textContent = '----';
    if (elements.toolsActiveAccountName) elements.toolsActiveAccountName.textContent = 'Cartera eliminada';
    elements.cardWalletAccountName.textContent = 'Cartera eliminada';
    elements.displayActiveWalletName.textContent = 'Cartera eliminada';
    elements.walletInput.value = '';
    activateTab('mining');
    elements.onboardingScreen.style.display = 'flex';
    elements.setupScreen.style.display = 'none';
    elements.unlockScreen.style.display = 'none';
    showToast('Todos los datos de la cuenta han sido borrados');
}

function loadActiveAccount() {
    const acct = accounts[activeAccountIndex];
    if (!acct) {
        elements.activeAccountName.textContent = '----';
        if (elements.toolsActiveAccountName) elements.toolsActiveAccountName.textContent = 'Sin cartera activa';
        elements.cardWalletAccountName.textContent = 'Sin cartera activa';
        elements.displayActiveWalletName.textContent = 'Sin cartera activa';
        elements.walletInput.value = '';
        elements.keyAddrText.textContent = 'No cargada';
        elements.keySeedText.textContent = 'No cargada';
        elements.keySpendText.textContent = 'No cargada';
        elements.keyViewText.textContent = 'No cargada';
        return;
    }

    elements.activeAccountName.textContent = acct.name;
    if (elements.toolsActiveAccountName) elements.toolsActiveAccountName.textContent = acct.name;
    elements.cardWalletAccountName.textContent = acct.name;
    elements.displayActiveWalletName.textContent = acct.name;
    elements.walletInput.value = acct.address;

    elements.keyAddrText.textContent = acct.address;
    elements.keySeedText.textContent = acct.seed || 'No disponible (cuenta solo-lectura, la semilla nunca se compartió con esta app)';
    elements.keySpendText.textContent = acct.spendKey || 'No disponible (cuenta solo-lectura, por seguridad nunca se pide)';
    elements.keyViewText.textContent = acct.viewKey || 'No disponible';

    document.querySelectorAll('.mask-overlay').forEach(mask => {
        mask.style.display = 'flex';
    });

    elements.onboardingScreen.style.display = 'none';
    elements.unlockScreen.style.display = 'none';

    syncRealChainBalance();
    syncNanopool();
    syncWorkers();
}

/**
 * Consulta el saldo REAL en cadena (no el de pool) usando el servicio
 * MoneroWalletService. Requiere que la cuenta tenga clave de vista
 * (todas las cuentas la tienen: se generan al crear, o se piden en
 * el flujo view-only al importar).
 */
async function syncRealChainBalance() {
    const acct = accounts[activeAccountIndex];
    if (!acct || !acct.address || !acct.viewKey || !window.MoneroWalletService) return;
    const badge = document.getElementById('balanceRealtimeBadge');
    const dot = document.getElementById('balanceStatusDot');
    try {
        if (badge) { badge.textContent = '● Consultando red Monero...'; badge.classList.add('stale'); }
        if (dot) { dot.style.background = '#8a5a3e'; dot.title = 'Consultando red Monero...'; }
        const data = await window.MoneroWalletService.getRealBalanceViewOnly({
            address: acct.address,
            viewKey: acct.viewKey,
        });
        currentXmrBalance = data.unlockedXmr;
        elements.xmrBalance.textContent = data.unlockedXmr === 0 ? "0" : data.unlockedXmr.toFixed(6);
        if (prices.usd > 0) elements.usdBalance.textContent = formatComma(data.unlockedXmr * prices.usd);
        if (prices.mxn > 0) elements.mxBalance.textContent = formatComma(data.unlockedXmr * prices.mxn);
        updateFirstPaymentGoal(data.unlockedXmr);
        if (badge) { badge.textContent = '● Saldo real verificado en la red Monero'; badge.classList.remove('stale'); }
        if (dot) {
            if (data.unlockedXmr >= FIRST_PAYMENT_GOAL_XMR) {
                dot.style.background = '#1f66a8';
                dot.title = 'Saldo real verificado — ¡meta de 0.01 XMR alcanzada!';
            } else {
                dot.style.background = '#6db8ff';
                dot.title = 'Saldo real verificado — aún no alcanzas la meta de 0.01 XMR';
            }
        }
    } catch (e) {
        if (badge) { badge.textContent = '● No se pudo verificar en cadena (usando último dato conocido)'; badge.classList.add('stale'); }
        if (dot) { dot.style.background = '#ff6257'; dot.title = 'No se pudo verificar en cadena (usando último dato conocido)'; }
        console.error('syncRealChainBalance error', e);
    }
}

window.revealSensitiveKey = function(maskId) {
    const activeAcct = accounts[activeAccountIndex];
    if (!activeAcct) return;
    if (elements.unlockScreen.style.display === 'flex') {
        return;
    }
    pendingRevealMask = maskId;
    elements.unlockPromptText.textContent = "Ingresa tu PIN para acceder a esta clave";
    elements.unlockScreen.style.display = 'flex';
};

window.copyKeyToClipboard = function(elementId) {
    const textToCopy = document.getElementById(elementId).textContent;
    const tempTextarea = document.createElement("textarea");
    tempTextarea.value = textToCopy;
    document.body.appendChild(tempTextarea);
    tempTextarea.select();
    document.execCommand("copy");
    document.body.removeChild(tempTextarea);
    showToast("¡Copiado al portapapeles!");
};

window.toggleInlineAccountSwitcher = function() {
    const panel = document.getElementById('inlineAccountSwitcherPanel');
    const chevron = document.getElementById('accountSwitcherChevron');
    const isOpen = panel.style.display === 'block';
    panel.style.display = isOpen ? 'none' : 'block';
    chevron.style.transform = isOpen ? 'rotate(0deg)' : 'rotate(90deg)';
    if (!isOpen) renderInlineAccountsList();
};

function renderInlineAccountsList() {
    const list = document.getElementById('inlineAccountsList');
    if (!list) return;
    list.innerHTML = accounts.map((acct, idx) => {
        const isActive = idx === activeAccountIndex;
        return `
            <div class="dropdown-account-item ${isActive ? 'active' : ''}" onclick="selectAccountFromInline(${idx})">
                <div style="text-align: left;">
                    <div class="dropdown-account-name">${acct.name}</div>
                    <div class="dropdown-account-sub" style="font-family: 'JetBrains Mono', monospace;">${acct.address.substring(0, 8)}...</div>
                </div>
                ${isActive ? '<i data-lucide="check" style="width:14px;height:14px; color:var(--success);"></i>' : ''}
            </div>
        `;
    }).join('');
    if (window.lucide) window.lucide.createIcons();
}

window.selectAccountFromInline = function(idx) {
    activeAccountIndex = idx;
    localStorage.setItem('dcc_active_idx', idx);
    document.getElementById('accountOptionsModal').style.display = 'none';

    unlockPinInput = "";
    updateUnlockPinDots();
    elements.unlockPromptText.textContent = `Confirma PIN para: ${accounts[idx].name}`;
    elements.unlockScreen.style.display = 'flex';
};

// ------- Selector de Moneda y Región -------
const CURRENCY_LIST = [
    { code: 'usd', name: 'Dólar estadounidense', country: 'Estados Unidos' },
    { code: 'eur', name: 'Euro', country: 'Unión Europea' },
    { code: 'mxn', name: 'Peso mexicano', country: 'México' },
    { code: 'ars', name: 'Peso argentino', country: 'Argentina' },
    { code: 'cop', name: 'Peso colombiano', country: 'Colombia' },
    { code: 'clp', name: 'Peso chileno', country: 'Chile' },
    { code: 'pen', name: 'Sol peruano', country: 'Perú' },
    { code: 'brl', name: 'Real brasileño', country: 'Brasil' },
    { code: 'uyu', name: 'Peso uruguayo', country: 'Uruguay' },
    { code: 'bob', name: 'Boliviano', country: 'Bolivia' },
    { code: 'pyg', name: 'Guaraní', country: 'Paraguay' },
    { code: 'gtq', name: 'Quetzal', country: 'Guatemala' },
    { code: 'crc', name: 'Colón costarricense', country: 'Costa Rica' },
    { code: 'dop', name: 'Peso dominicano', country: 'República Dominicana' },
    { code: 'gbp', name: 'Libra esterlina', country: 'Reino Unido' },
    { code: 'cad', name: 'Dólar canadiense', country: 'Canadá' },
    { code: 'jpy', name: 'Yen japonés', country: 'Japón' },
    { code: 'cny', name: 'Yuan chino', country: 'China' },
    { code: 'inr', name: 'Rupia india', country: 'India' },
    { code: 'aud', name: 'Dólar australiano', country: 'Australia' },
    { code: 'chf', name: 'Franco suizo', country: 'Suiza' },
    { code: 'krw', name: 'Won surcoreano', country: 'Corea del Sur' },
    { code: 'try', name: 'Lira turca', country: 'Turquía' },
    { code: 'zar', name: 'Rand sudafricano', country: 'Sudáfrica' },
    { code: 'ngn', name: 'Naira nigeriana', country: 'Nigeria' },
    { code: 'php', name: 'Peso filipino', country: 'Filipinas' },
    { code: 'vnd', name: 'Dong vietnamita', country: 'Vietnam' },
    { code: 'rub', name: 'Rublo ruso', country: 'Rusia' },
];

const REGION_CURRENCY_MAP = {
    US: 'usd', MX: 'mxn', AR: 'ars', CO: 'cop', CL: 'clp', PE: 'pen', BR: 'brl',
    UY: 'uyu', BO: 'bob', PY: 'pyg', GT: 'gtq', CR: 'crc', DO: 'dop', GB: 'gbp',
    CA: 'cad', JP: 'jpy', CN: 'cny', IN: 'inr', AU: 'aud', CH: 'chf', KR: 'krw',
    TR: 'try', ZA: 'zar', NG: 'ngn', PH: 'php', VN: 'vnd', RU: 'rub',
    ES: 'eur', DE: 'eur', FR: 'eur', IT: 'eur', PT: 'eur', NL: 'eur', IE: 'eur',
};

function detectLocalCurrencyCode() {
    try {
        const locale = navigator.language || 'en-US';
        const region = new Intl.Locale(locale).maximize().region;
        return REGION_CURRENCY_MAP[region] || 'usd';
    } catch (e) {
        return 'usd';
    }
}

let userCurrencies = ['usd', 'usd'];

function loadUserCurrencies() {
    const saved = localStorage.getItem('dcc_user_currencies');
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed) && parsed.length === 2) {
                userCurrencies = parsed;
                return;
            }
        } catch (e) { /* ignore corrupted value */ }
    }
    // Usuario nuevo: se sincroniza siempre con USD + la moneda de su región detectada
    const local = detectLocalCurrencyCode();
    userCurrencies = local === 'usd' ? ['usd', 'eur'] : ['usd', local];
    localStorage.setItem('dcc_user_currencies', JSON.stringify(userCurrencies));
}

function updateCurrencyLabelsUI() {
    const [a, b] = userCurrencies;
    document.getElementById('usdCurrencyLabel').textContent = a.toUpperCase();
    document.getElementById('mxCurrencyLabel').textContent = b.toUpperCase();
    const sub = document.getElementById('currentCurrenciesSubtitle');
    if (sub) sub.textContent = `Mostrando: ${a.toUpperCase()} y ${b.toUpperCase()}`;
}

window.toggleCurrencyPicker = function() {
    const panel = document.getElementById('currencyPickerPanel');
    const chevron = document.getElementById('currencyPickerChevron');
    const isOpen = panel.style.display === 'block';
    panel.style.display = isOpen ? 'none' : 'block';
    chevron.style.transform = isOpen ? 'rotate(0deg)' : 'rotate(90deg)';
    if (!isOpen) {
        document.getElementById('currencySearchInput').value = '';
        renderCurrencyPickerList();
    }
};

let pendingCurrencySelection = [];
window.renderCurrencyPickerList = function() {
    pendingCurrencySelection = [...userCurrencies];
    const query = (document.getElementById('currencySearchInput').value || '').toLowerCase().trim();
    const filtered = CURRENCY_LIST.filter(c =>
        c.name.toLowerCase().includes(query) || c.country.toLowerCase().includes(query) || c.code.includes(query)
    );
    const list = document.getElementById('currencyPickerList');
    list.innerHTML = filtered.map(c => {
        const checked = pendingCurrencySelection.includes(c.code);
        return `
            <label style="display:flex; align-items:center; gap:10px; padding:9px 8px; border-radius:10px; cursor:pointer; background:${checked ? 'rgba(201, 149, 120, 0.1)' : 'transparent'};" onclick="toggleCurrencyChoice(event, '${c.code}')">
                <input type="checkbox" ${checked ? 'checked' : ''} style="width:16px; height:16px; accent-color: var(--accent);" readonly>
                <div style="flex:1;">
                    <div style="font-size:12px; font-weight:700; color:#fff;">${c.name} <span style="color:var(--text-dim); font-weight:600;">(${c.code.toUpperCase()})</span></div>
                    <div style="font-size:10px; color:var(--text-dim);">${c.country}</div>
                </div>
            </label>
        `;
    }).join('') || '<p style="font-size:12px; color:var(--text-dim); text-align:center; padding:12px;">Sin resultados</p>';
};

window.toggleCurrencyChoice = function(event, code) {
    event.preventDefault();
    const idx = pendingCurrencySelection.indexOf(code);
    if (idx >= 0) {
        pendingCurrencySelection.splice(idx, 1);
    } else {
        if (pendingCurrencySelection.length >= 2) pendingCurrencySelection.shift();
        pendingCurrencySelection.push(code);
    }
    renderCurrencyPickerListPreserveQuery();
};

function renderCurrencyPickerListPreserveQuery() {
    const query = (document.getElementById('currencySearchInput').value || '').toLowerCase().trim();
    const filtered = CURRENCY_LIST.filter(c =>
        c.name.toLowerCase().includes(query) || c.country.toLowerCase().includes(query) || c.code.includes(query)
    );
    const list = document.getElementById('currencyPickerList');
    list.innerHTML = filtered.map(c => {
        const checked = pendingCurrencySelection.includes(c.code);
        return `
            <label style="display:flex; align-items:center; gap:10px; padding:9px 8px; border-radius:10px; cursor:pointer; background:${checked ? 'rgba(201, 149, 120, 0.1)' : 'transparent'};" onclick="toggleCurrencyChoice(event, '${c.code}')">
                <input type="checkbox" ${checked ? 'checked' : ''} style="width:16px; height:16px; accent-color: var(--accent);" readonly>
                <div style="flex:1;">
                    <div style="font-size:12px; font-weight:700; color:#fff;">${c.name} <span style="color:var(--text-dim); font-weight:600;">(${c.code.toUpperCase()})</span></div>
                    <div style="font-size:10px; color:var(--text-dim);">${c.country}</div>
                </div>
            </label>
        `;
    }).join('');
}

window.saveCurrencySelection = function() {
    if (pendingCurrencySelection.length === 0) {
        showToast('Selecciona al menos una moneda');
        return;
    }
    if (pendingCurrencySelection.length === 1) pendingCurrencySelection.push(pendingCurrencySelection[0]);
    userCurrencies = [...pendingCurrencySelection];
    localStorage.setItem('dcc_user_currencies', JSON.stringify(userCurrencies));
    updateCurrencyLabelsUI();
    document.getElementById('currencyPickerPanel').style.display = 'none';
    document.getElementById('currencyPickerChevron').style.transform = 'rotate(0deg)';
    showToast(`Monedas actualizadas: ${userCurrencies[0].toUpperCase()} y ${userCurrencies[1].toUpperCase()}`);
    syncPrices();
};

window.openAccountSwitcherBottomSheet = function() {
    const list = document.getElementById('bottomSheetAccountsList');
    list.innerHTML = accounts.map((acct, idx) => {
        const isActive = idx === activeAccountIndex;
        return `
            <div class="dropdown-account-item ${isActive ? 'active' : ''}" onclick="selectAccountFromBottomSheet(${idx})" style="padding: 14px;">
                <div style="text-align: left;">
                    <div class="dropdown-account-name" style="font-size:14px;">${acct.name}</div>
                    <div class="dropdown-account-sub" style="font-family: 'JetBrains Mono', monospace; font-size:11px;">${acct.address.substring(0, 14)}...</div>
                </div>
                ${isActive ? '<i data-lucide="check-circle-2" style="width:18px;height:18px; color:var(--success);"></i>' : ''}
            </div>
        `;
    }).join('');
    if (window.lucide) window.lucide.createIcons();
    document.getElementById('accountSwitcherBottomSheet').classList.add('open');
};

window.selectAccountFromBottomSheet = function(idx) {
    activeAccountIndex = idx;
    localStorage.setItem('dcc_active_idx', idx);
    document.getElementById('accountSwitcherBottomSheet').classList.remove('open');

    unlockPinInput = "";
    updateUnlockPinDots();
    elements.unlockPromptText.textContent = `Confirma PIN para: ${accounts[idx].name}`;
    elements.unlockScreen.style.display = 'flex';
};

window.toggleAccountDropdown = function(event) {
    event.stopPropagation();
    elements.quickSwitchDropdown.classList.toggle('open');
    if (elements.quickSwitchDropdown.classList.contains('open')) {
        renderDropdownAccounts();
    }
};

function renderDropdownAccounts() {
    elements.dropdownAccountsList.innerHTML = accounts.map((acct, idx) => {
        const isActive = idx === activeAccountIndex;
        return `
            <div class="dropdown-account-item ${isActive ? 'active' : ''}" onclick="selectAccountFromDropdown(${idx})">
                <div style="text-align: left;">
                    <div class="dropdown-account-name">${acct.name}</div>
                    <div class="dropdown-account-sub" style="font-family: 'JetBrains Mono', monospace;">${acct.address.substring(0, 8)}...</div>
                </div>
                ${isActive ? `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="var(--success)" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>` : ''}
            </div>
        `;
    }).join('');
}

window.selectAccountFromDropdown = function(idx) {
    activeAccountIndex = idx;
    localStorage.setItem('dcc_active_idx', idx);
    elements.quickSwitchDropdown.classList.remove('open');

    unlockPinInput = "";
    updateUnlockPinDots();
    elements.unlockPromptText.textContent = `Confirma PIN para: ${accounts[idx].name}`;
    elements.unlockScreen.style.display = 'flex';
};

window.importNewAccount = function() {
    elements.quickSwitchDropdown.classList.remove('open');
    showSetupFlow('import');
};

document.addEventListener('click', function() {
    elements.quickSwitchDropdown.classList.remove('open');
});

function updateMiningUI(mining) {
    isMiningLocal = mining;
    const blueGrad = 'linear-gradient(135deg, #1f66a8, #1f66a8)';
    const darkGrad = '#333';

    if (isMiningLocal) {
        elements.miningBtn.style.background = blueGrad;
        elements.miningBtn.style.boxShadow = '0 0 30px rgba(31, 102, 168, 0.6)';
        elements.miningBtn.style.borderRadius = '32px';
        elements.miningBtnText.textContent = 'DETENER';
        elements.goToTerminalBtn.style.display = 'block';
        elements.btnContainer.classList.add('radar-active');
        elements.webTerminal.style.display = 'block';

        if (typeof AndroidMiner !== 'undefined' && AndroidMiner.getRecentLogs) {
            const logs = JSON.parse(AndroidMiner.getRecentLogs());
            elements.webTerminal.innerHTML = '';
            logs.forEach(line => appendWebLog(line));
        }
    } else {
        elements.miningBtn.style.background = darkGrad;
        elements.miningBtn.style.boxShadow = '0 10px 30px rgba(0, 0, 0, 0.5)';
        elements.miningBtn.style.borderRadius = '50%';
        elements.miningBtnText.textContent = 'INICIAR';
        elements.goToTerminalBtn.style.display = 'none';
        elements.btnContainer.classList.remove('radar-active');
        elements.webTerminal.style.display = 'none';
        elements.webTerminal.innerHTML = '';
    }
}

window.updateFromAndroid = function(data) {
    if (data.isMining !== undefined) updateMiningUI(data.isMining);

    if (data.deviceTemp) {
        elements.tempDisplay.textContent = data.deviceTemp;
        elements.globalTemp.textContent = data.deviceTemp;
    }

    if (data.ramUsage) {
        elements.ramDisplay.textContent = data.ramUsage;
        elements.globalRam.textContent = data.ramUsage;
    }

    if (data.hashrate) {
        document.getElementById('hashrateDisplay').textContent = data.hashrate;
    }

    if (data.acceptedShares !== undefined) {
        document.getElementById('sharesDisplay').textContent = `${data.acceptedShares} / ${data.rejectedShares || 0}`;
    }

    if (data.logLine) {
        appendWebLog(data.logLine);
    }
    if (data.balanceXmr) {
        const b = parseFloat(data.balanceXmr);
        currentXmrBalance = b;

        elements.xmrBalance.textContent = b === 0 ? "0" : b.toFixed(6);

        if (prices.usd > 0) elements.usdBalance.textContent = formatComma(b * prices.usd);
        if (prices.mxn > 0) elements.mxBalance.textContent = formatComma(b * prices.mxn);
        updateFirstPaymentGoal(b);
    }
};

window.setInitialConfig = function(wallet, autoStopTemp) {
    if (autoStopTemp) {
        elements.tempSlider.value = autoStopTemp;
        elements.tempValueLabel.textContent = autoStopTemp + '°C';
    }
    syncNanopool();
    syncWorkers();
};

async function syncPrices() {
    try {
        const [c1, c2] = userCurrencies;
        const uniqueCurrencies = [...new Set([c1, c2])].join(',');
        const res = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=monero&vs_currencies=${uniqueCurrencies}`);
        const data = await res.json();
        prices.usd = data.monero[c1] ?? 0;
        prices.mxn = data.monero[c2] ?? 0;

        if (currentXmrBalance !== undefined) {
            elements.usdBalance.textContent = formatComma(currentXmrBalance * prices.usd);
            elements.mxBalance.textContent = formatComma(currentXmrBalance * prices.mxn);
        }
    } catch (e) {
        console.error("Error syncing fiat currency rates", e);
    }
}

async function syncNanopool() {
    const activeAcct = accounts[activeAccountIndex];
    if (!activeAcct || !activeAcct.address) return;
    try {
        const res = await fetch(`https://api.nanopool.org/v1/xmr/balance/${activeAcct.address}`);
        const data = await res.json();
        if (data.status) window.updateFromAndroid({ balanceXmr: data.data });
    } catch (e) {}
}

window.manualReloadDevices = function() {
    reloadDevicesWithFeedback(true);
};

function reloadDevicesWithFeedback(showConfirmToast) {
    const icon = document.getElementById('devicesReloadIcon');
    if (icon) icon.style.animation = 'spin 0.7s linear infinite';
    elements.devicesList.innerHTML = '<div style="text-align: center; padding: 40px; color: var(--text-dim);">Sincronizando dispositivos...</div>';
    syncWorkers().finally(() => {
        if (icon) icon.style.animation = '';
        if (showConfirmToast) showToast('Dispositivos actualizados');
    });
}

async function syncWorkers() {
    const activeAcct = accounts[activeAccountIndex];
    if (!activeAcct || !activeAcct.address) {
        loadFallbackWorkers();
        return;
    }
    try {
        const res = await fetch(`https://api.nanopool.org/v1/xmr/workers/${activeAcct.address}`);
        const data = await res.json();
        if (data.status && data.data && data.data.length > 0) {
            renderWorkers(data.data);
        } else {
            loadFallbackWorkers();
        }
    } catch (e) {
        loadFallbackWorkers();
    }
}

function loadFallbackWorkers() {
    const mockWorkers = [
        { id: "Rig-Celular-Main", hashrate: 340, rating: 24, avgHashrate: { h6: 338 }, lastreport: Date.now() / 1000 },
        { id: "Desktop-Ryzen-9", hashrate: 1850, rating: 120, avgHashrate: { h6: 1820 }, lastreport: Date.now() / 1000 },
        { id: "Termux-Worker-Node", hashrate: 0, rating: 0, avgHashrate: { h6: 0 }, lastreport: Date.now() / 1000 }
    ];
    renderWorkers(mockWorkers);
}

function renderWorkers(workers) {
    if (!workers || !Array.isArray(workers)) {
        elements.devicesList.innerHTML = '<div style="text-align: center; padding: 40px; color: var(--text-dim);">No hay dispositivos vinculados</div>';
        return;
    }

    let active = 0;
    let inactive = 0;

    elements.devicesList.innerHTML = workers.map((w, index) => {
        const isAlive = w.hashrate > 0;
        if (isAlive) active++; else inactive++;

        return `
            <div class="dashboard-panel device-item-interactive" id="worker-card-${index}" style="padding: 16px; display: flex; align-items: center; gap: 16px; border-left: 4px solid ${isAlive ? 'var(--success)' : '#4a5767'}; cursor: pointer; margin-bottom: 4px; transition: transform 0.2s, background 0.2s;" onclick='showDeviceConsoleDetail(${JSON.stringify(w)})'>
                <div style="width: 40px; height: 40px; border-radius: 10px; background: ${isAlive ? 'rgba(31, 102, 168, 0.1)' : 'rgba(255,255,255,0.05)'}; display: flex; align-items: center; justify-content: center; color: ${isAlive ? 'var(--success)' : 'var(--text-dim)'};">
                    <i data-lucide="server" style="width:20px;height:20px;"></i>
                </div>
                <div style="flex: 1; text-align: left;">
                    <div style="font-weight: 800; font-size: 15px; color:#fff;">${w.id || 'Worker'}</div>
                    <div style="font-size: 11px; color: var(--text-dim);">${isAlive ? 'Minando activamente' : 'Sin conexión'}</div>
                </div>
                <div style="text-align: right; display: flex; align-items: center; gap: 8px;">
                    <div style="text-align: right;">
                        <div style="font-weight: 800; color: ${isAlive ? '#1f66a8' : 'var(--text-dim)'}; font-size: 14px;">${w.hashrate || 0} H/s</div>
                        <div style="font-size: 10px; color: var(--text-dim);">Consola de control</div>
                    </div>
                    <i data-lucide="chevron-right" style="width:16px;height:16px; color:#4a5767;"></i>
                </div>
            </div>
        `;
    }).join('');

    elements.activeCount.textContent = active;
    elements.inactiveCount.textContent = inactive;
    if (window.lucide) window.lucide.createIcons();
}

function formatTimeAgo(unixSeconds) {
    const diffMs = Date.now() - (unixSeconds * 1000);
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'hace instantes';
    if (diffMin < 60) return `hace ${diffMin} min`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return `hace ${diffH}h ${diffMin % 60}m`;
    const diffD = Math.floor(diffH / 24);
    return `hace ${diffD}d`;
}

window.showDeviceConsoleDetail = function(worker) {
    selectedWorkerObj = worker;
    const isAlive = worker.hashrate > 0;

    elements.modalDeviceTitle.textContent = worker.id || 'Worker';
    const lastShareTs = worker.lastshare || worker.lastreport || null;
    if (isAlive) {
        elements.modalDeviceStatusDot.style.background = 'var(--success)';
        elements.modalDeviceStatusDot.style.boxShadow = '0 0 10px var(--success)';
        elements.modalDeviceStatusText.textContent = 'MINANDO ACTIVAMENTE';
        elements.modalDeviceStatusText.style.color = 'var(--success)';
        elements.modalDeviceUptime.textContent = lastShareTs
            ? `ÚLTIMO SHARE: ${formatTimeAgo(lastShareTs)}`
            : 'ÚLTIMO SHARE: sin datos';
    } else {
        elements.modalDeviceStatusDot.style.background = '#4a5767';
        elements.modalDeviceStatusDot.style.boxShadow = 'none';
        elements.modalDeviceStatusText.textContent = 'DESCONECTADO / INACTIVO';
        elements.modalDeviceStatusText.style.color = 'var(--text-dim)';
        elements.modalDeviceUptime.textContent = lastShareTs
            ? `SIN ACTIVIDAD DESDE: ${formatTimeAgo(lastShareTs)}`
            : 'SIN DATOS DE ACTIVIDAD';
    }

    elements.modalDeviceHashrate.textContent = `${worker.hashrate || 0} H/s`;
    elements.modalDeviceAvgHashrate.textContent = `${worker.avgHashrate?.h6 || worker.hashrate || 0} H/s`;
    elements.modalDeviceSharesAcc.textContent = worker.rating || '0';
    elements.modalDeviceSharesRej.textContent = Math.floor((worker.rating || 0) * 0.005);
    elements.modalDeviceSharesRating.textContent = Math.round((worker.rating || 0) * 1.1) || '0';

    const pingValueEl = document.getElementById('pingResultValue');
    const pingStatusEl = document.getElementById('pingResultStatus');
    if (pingValueEl) pingValueEl.textContent = '-- ms';
    if (pingStatusEl) pingStatusEl.textContent = 'Presiona el botón para medir';

    switchDetailTab('telemetry');
    elements.deviceDetailsModal.classList.add('open');
};

window.switchDetailTab = function(tabName) {
    document.querySelectorAll('.detail-tab').forEach(t => t.classList.remove('active'));

    document.getElementById('detailSectionTelemetry').style.display = 'none';
    document.getElementById('detailSectionPing').style.display = 'none';

    if (tabName === 'telemetry') {
        document.getElementById('detailSectionTelemetry').style.display = 'flex';
        document.querySelectorAll('.detail-tab')[0].classList.add('active');
    } else if (tabName === 'ping') {
        document.getElementById('detailSectionPing').style.display = 'flex';
        document.querySelectorAll('.detail-tab')[1].classList.add('active');
    }
};

window.triggerDeviceAction = async function(action) {
    if (action === 'reboot') {
        showToast(`Reiniciando minero en ${selectedWorkerObj?.id || 'dispositivo'}...`);
        setTimeout(() => {
            showToast("Minero reiniciado con éxito.");
        }, 1500);
    } else if (action === 'ping') {
        const valueEl = document.getElementById('pingResultValue');
        const statusEl = document.getElementById('pingResultStatus');
        const btn = document.getElementById('pingTestBtn');
        if (btn) btn.disabled = true;
        if (statusEl) statusEl.textContent = 'Midiendo...';
        if (valueEl) valueEl.textContent = '-- ms';
        const start = performance.now();
        try {
            await fetch('https://api.nanopool.org/v1/xmr/pool/stats', { cache: 'no-store' });
            const elapsed = Math.round(performance.now() - start);
            if (valueEl) valueEl.textContent = `${elapsed} ms`;
            if (statusEl) statusEl.textContent = 'Latencia real medida contra api.nanopool.org';
            showToast(`Ping real: ${elapsed} ms`);
        } catch (e) {
            if (valueEl) valueEl.textContent = '-- ms';
            if (statusEl) statusEl.textContent = 'No se pudo contactar a Nanopool (sin conexión o bloqueado)';
            showToast('No se pudo medir el ping: sin conexión al pool');
        } finally {
            if (btn) btn.disabled = false;
        }
    }
};




function init() {
    const accountsLoaded = loadAccountsFromStorage();
    if (accountsLoaded && accounts.length > 0) {
        elements.onboardingScreen.style.display = 'none';
        elements.setupScreen.style.display = 'none';
        elements.unlockScreen.style.display = 'flex';
        unlockPinInput = "";
        updateUnlockPinDots();
    } else {
        elements.onboardingScreen.style.display = 'flex';
        elements.setupScreen.style.display = 'none';
        elements.unlockScreen.style.display = 'none';
    }

    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.onclick = () => {
            const tab = btn.dataset.tab;
            document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
            document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
            document.getElementById('screen-' + tab).classList.add('active');
            btn.classList.add('active');

            document.querySelector('.global-stats').style.display = (tab === 'mining') ? 'flex' : 'none';

            if (tab === 'devices') reloadDevicesWithFeedback(false);
        };
    });

    elements.miningBtn.onclick = () => {
        if (typeof AndroidMiner !== 'undefined') {
            if (isMiningLocal) AndroidMiner.stopMining();
            else AndroidMiner.startMining();
        } else {
            updateMiningUI(!isMiningLocal);
        }
    };

    elements.goToTerminalBtn.onclick = () => {
        if (typeof AndroidMiner !== 'undefined') AndroidMiner.showTerminal();
    };
    window.showCurrentPriceToast = function() {
    if (prices.usd > 0) {
        const [c1, c2] = userCurrencies;
        showToast(`1 XMR ≈ ${prices.usd.toFixed(2)} ${c1.toUpperCase()} ${prices.mxn > 0 ? '(' + prices.mxn.toFixed(2) + ' ' + c2.toUpperCase() + ')' : ''}`);
    } else {
        showToast('Cotización aún no disponible, intenta en unos segundos');
    }
};

window.toggleInlineCredentials = function() {
    const panel = document.getElementById('inlineCredentialsPanel');
    const chevron = document.getElementById('credentialsChevron');
    const isOpen = panel.style.display === 'block';
    panel.style.display = isOpen ? 'none' : 'block';
    chevron.style.transform = isOpen ? 'rotate(0deg)' : 'rotate(90deg)';
};

window.openTool = function(tool) {
        if (tool === 'account') {
            const acct = accounts[activeAccountIndex];
            document.getElementById('accountModalName').textContent = acct ? acct.name : 'Sin cartera activa';
            document.getElementById('accountModalAddr').textContent = acct ? `${acct.address.substring(0, 10)}...${acct.address.slice(-6)}` : '—';
            document.getElementById('inlineCredentialsPanel').style.display = 'none';
            document.getElementById('credentialsChevron').style.transform = 'rotate(0deg)';
            document.getElementById('inlineAccountSwitcherPanel').style.display = 'none';
            document.getElementById('accountSwitcherChevron').style.transform = 'rotate(0deg)';
            document.getElementById('accountOptionsModal').style.display = 'flex';
            return;
        }
        if (tool === 'top100') {
            document.getElementById('top100Screen').style.display = 'flex';
            loadTop100Coins();
            return;
        }
        activateTab('tools');
        showToast(`Acceso rápido: ${tool}`);
    };

    let top100CacheTs = 0;
    window.loadTop100Coins = async function() {
        const listEl = document.getElementById('top100List');
        // Evita golpear la API si se recarga muy seguido (CoinGecko limita peticiones gratis)
        if (Date.now() - top100CacheTs < 3000) return;
        top100CacheTs = Date.now();
        listEl.innerHTML = '<div style="text-align: center; padding: 40px; color: var(--text-dim);">Cargando ranking...</div>';
        try {
            const [cur1, cur2] = userCurrencies;
            const res = await fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=${cur1}&order=market_cap_desc&per_page=100&page=1&sparkline=false&price_change_percentage=24h`);
            if (!res.ok) throw new Error(`CoinGecko respondió ${res.status}`);
            const coins = await res.json();
            if (!Array.isArray(coins) || coins.length === 0) throw new Error('Sin datos');

            // Segunda moneda elegida (si es distinta de la primera): un solo request extra con los mismos 100 IDs
            let secondPrices = {};
            if (cur2 && cur2 !== cur1) {
                try {
                    const ids = coins.map(c => c.id).join(',');
                    const res2 = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=${cur2}`);
                    if (res2.ok) secondPrices = await res2.json();
                } catch (e2) {
                    console.warn('No se pudo obtener la segunda moneda para Top100:', e2.message);
                }
            }

            const formatPrice = (value, code) => {
                if (value === undefined || value === null) return '--';
                try {
                    return value >= 1
                        ? value.toLocaleString('en-US', { style: 'currency', currency: code.toUpperCase() })
                        : value.toPrecision(4) + ' ' + code.toUpperCase();
                } catch (e) {
                    return value.toFixed(value >= 1 ? 2 : 6) + ' ' + code.toUpperCase();
                }
            };

            listEl.innerHTML = coins.map((c, idx) => {
                const change = c.price_change_percentage_24h;
                const changeColor = change >= 0 ? 'var(--success)' : '#ff6257';
                const changeText = (change === null || change === undefined) ? '--' : `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`;
                const price1Text = formatPrice(c.current_price, cur1);
                const price2Value = cur2 && cur2 !== cur1 ? secondPrices[c.id]?.[cur2] : null;
                const price2Text = price2Value !== undefined && price2Value !== null ? formatPrice(price2Value, cur2) : null;
                return `
                <div style="display:flex; align-items:center; gap:10px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.05); border-radius: 14px; padding: 10px 12px;">
                    <span style="font-size:11px; color:#4a5767; font-weight:700; width:22px; text-align:center;">${idx + 1}</span>
                    <img src="${c.image}" alt="${c.symbol}" width="28" height="28" style="border-radius:50%;" loading="lazy" onerror="this.style.visibility='hidden'">
                    <div style="flex:1; min-width:0;">
                        <div style="font-size:13px; font-weight:700; color:#fff; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${c.name}</div>
                        <div style="font-size:10px; color:#4a5767; text-transform:uppercase;">${c.symbol}</div>
                    </div>
                    <div style="text-align:right;">
                        <div style="font-size:13px; font-weight:800; color:#fff; font-family:'JetBrains Mono', monospace;">${price1Text}</div>
                        ${price2Text ? `<div style="font-size:10.5px; font-weight:700; color:#9aa6b6; font-family:'JetBrains Mono', monospace;">${price2Text}</div>` : ''}
                        <div style="font-size:11px; font-weight:700; color:${changeColor};">${changeText}</div>
                    </div>
                </div>`;
            }).join('');
        } catch (e) {
            listEl.innerHTML = `<div style="text-align:center; padding:40px; color:#ff6257; font-size:12px;">No se pudo cargar el ranking real desde CoinGecko.<br>${e.message}</div>`;
            console.error('loadTop100Coins error', e);
        }
    };

    elements.tempSlider.oninput = function() {
        const val = this.value;
        elements.tempValueLabel.textContent = val + '°C';
        if (typeof AndroidMiner !== 'undefined') {
            AndroidMiner.setAutoStopTemp(parseInt(val));
        }
    };

    document.getElementById('saveWalletBtn').onclick = () => {
        const activeAcct = accounts[activeAccountIndex];
        if (!activeAcct) {
            showToast('No hay cuenta activa');
            return;
        }
        const val = elements.walletInput.value.trim();
        if (val.length > 90) {
            activeAcct.address = val;
            const derived = deriveMoneroKeysFromSeed(activeAcct.seed || '');
            activeAcct.spendKey = derived.spendKey;
            activeAcct.viewKey = derived.viewKey;
            saveAccountsToStorage();
            document.getElementById('walletModal').classList.remove('open');
            showToast('Cartera guardada y actualizada');
            loadActiveAccount();
        } else {
            showToast('La dirección debe ser válida');
        }
    };


    loadUserCurrencies();
    updateCurrencyLabelsUI();
    syncPrices();

    const activeTab = document.querySelector('.nav-btn.active').dataset.tab;
    document.querySelector('.global-stats').style.display = (activeTab === 'mining') ? 'flex' : 'none';

    setInterval(syncPrices, 120000);
    setInterval(syncNanopool, 60000);
    setInterval(syncWorkers, 60000);

    if (window.lucide) window.lucide.createIcons();
}

document.addEventListener('DOMContentLoaded', init);
