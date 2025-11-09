document.addEventListener('DOMContentLoaded', () => {
    firebase.auth().onAuthStateChanged(user => {
        const ADMIN_EMAIL = "vini@eklesia.com";

        if (user && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
            const sheetListContainer = document.getElementById('sheet-list-container');
            const logoutBtn = document.getElementById('logout-btn');
            const db = firebase.firestore();
            const rtdb = firebase.database();
            
            const messageModal = document.getElementById('message-modal');
            const messageForm = document.getElementById('message-form');
            const messageModalTitle = document.getElementById('message-modal-title');
            const messageTargetIdInput = document.getElementById('message-target-id');
            const messageTextInput = document.getElementById('message-text');

            const moneyModal = document.getElementById('money-modal');
            const moneyModalTitle = document.getElementById('money-modal-title');
            const moneyTargetIdInput = document.getElementById('money-target-id');
            const moneyAmountInput = document.getElementById('money-amount');
            const moneyAddBtn = document.getElementById('money-add-btn');
            const moneyRemoveBtn = document.getElementById('money-remove-btn');
            
            // NOVO: Modal de Comando de Descanso Remoto
            const restModal = document.getElementById('rest-modal');
            const restModalTitle = document.getElementById('rest-modal-title');
            const restTargetIdInput = document.getElementById('rest-target-id');
            // FIM NOVO

            let agentStatusCache = {};
            let agentNames = {};

            const mentalStates = [
                { threshold: 80, name: 'Controlado', className: 'state-controlled' },
                { threshold: 60, name: 'Abalado', className: 'state-shaken' },
                { threshold: 40, name: 'Perturbado', className: 'state-disturbed' },
                { threshold: 20, name: 'Instável', className: 'state-unstable' },
                { threshold: 0, name: 'Enlouquecendo', className: 'state-insane' }
            ];

            const getMentalState = (sanityStatus) => {
                if (!sanityStatus || typeof sanityStatus.current !== 'number' || typeof sanityStatus.max !== 'number' || sanityStatus.max === 0) {
                    return { name: 'Desconhecido', className: 'state-unknown' };
                }
                const percentage = (sanityStatus.current / sanityStatus.max) * 100;
                for (const state of mentalStates) {
                    if (percentage >= state.threshold) {
                        return state;
                    }
                }
                return mentalStates[mentalStates.length - 1];
            };

            const showToast = (message, isError = false) => {
                const toastContainer = document.getElementById('toast-container');
                if (!toastContainer) return;
                const toast = document.createElement('div');
                toast.className = 'toast';
                if (isError) toast.classList.add('error');
                toast.textContent = message;
                toastContainer.appendChild(toast);
                setTimeout(() => { toast.classList.add('fade-out'); toast.addEventListener('animationend', () => toast.remove()); }, 5000);
            };

            const openModal = (modalElement) => { modalElement.style.display = 'flex'; setTimeout(() => modalElement.classList.add('active'), 10); };
            const closeModal = (modalElement) => { modalElement.classList.remove('active'); setTimeout(() => { if(modalElement) modalElement.style.display = 'none'; }, 300); };
            
            const setupPresenceListener = () => {
                const statusRef = rtdb.ref('status');
                statusRef.on('value', (snapshot) => {
                    const statuses = snapshot.val() || {};
                    document.querySelectorAll('.status-indicator').forEach(indicator => {
                        const userId = indicator.id.replace('status-', '');
                        const currentState = statuses[userId]?.state || 'offline';
                        const previousState = agentStatusCache[userId];
                        
                        indicator.className = `status-indicator ${currentState}`;
                        indicator.title = currentState === 'online' ? 'Online' : 'Offline';

                        if (currentState === 'online' && previousState !== 'online') {
                            const agentName = agentNames[userId] || 'Um agente';
                            showToast(`${agentName} acessou a ficha.`);
                        }
                        
                        agentStatusCache[userId] = currentState;
                    });
                });
            };

            const setupRealtimeListener = () => {
                sheetListContainer.innerHTML = '<div class="empty-state">Sincronizando dossiês de agentes...</div>';

                db.collection("fichas").orderBy("createdAt", "desc").onSnapshot(querySnapshot => {
                    sheetListContainer.innerHTML = ''; 
                    agentNames = {};

                    if (querySnapshot.empty || (querySnapshot.docs.length === 1 && querySnapshot.docs[0].data().email === ADMIN_EMAIL)) {
                         sheetListContainer.innerHTML = '<div class="empty-state">[ NENHUM AGENTE REGISTRADO ]</div>';
                         return;
                    }

                    querySnapshot.forEach(doc => {
                        const sheetData = doc.data();
                        if (sheetData.email === ADMIN_EMAIL) return; 

                        const sheetId = doc.id;
                        const charData = sheetData.characterData || {};
                        const charName = charData.name || sheetData.email;
                        agentNames[sheetId] = charName;

                        const lastModified = charData.lastModified;
                        const status = charData.status || {};
                        const hp = status.hp || { current: 'N/A', max: 'N/A' };
                        const sanityStatus = status.sanity || { current: 100, max: 100 };
                        
                        const money = Number(sheetData.money ?? charData.money) || 0;
                        
                        const initialStatus = agentStatusCache[sheetId] || 'offline';
                        const mentalState = getMentalState(sanityStatus);

                        const sheetCard = document.createElement('div');
                        sheetCard.className = 'detailed-item agent-card';
                        sheetCard.dataset.id = sheetId;
                        
                        // NOVO HTML PARA O CARD DO AGENTE (COM BOTÃO DE DESCANSO)
                        sheetCard.innerHTML = `
                            <div class="agent-card-header">
                                <div class="status-indicator ${initialStatus}" id="status-${sheetId}" title="${initialStatus}"></div>
                                <i class="fas fa-user-secret agent-icon"></i>
                                <div class="agent-info">
                                    <h4>${charName}</h4>
                                    <div class="agent-email">${sheetData.email}</div>
                                </div>
                            </div>
                            <div class="agent-stats-grid">
                                <div class="agent-stat"> <i class="fas fa-heartbeat"></i> <span>${hp.current} / ${hp.max}</span> </div>
                                <div class="agent-stat"> <i class="fas fa-dollar-sign"></i> <span>$${money.toFixed(2)}</span> </div>
                                <div class="agent-stat ${mentalState.className}"> <i class="fas fa-brain"></i> <span>${mentalState.name}</span> </div>
                            </div>
                            <p class="sync-info">Última Sincronização: ${lastModified ? new Date(lastModified.seconds * 1000).toLocaleString('pt-BR') : 'Nenhuma'}</p>
                            <div class="item-actions">
                                <button class="btn-action use" data-action="load" data-id="${sheetId}"><i class="fas fa-folder-open"></i> Carregar</button>
                                <button class="btn-action money" data-action="send-money" data-id="${sheetId}" data-name="${charName}"><i class="fas fa-dollar-sign"></i> Dinheiro</button>
                                <button class="btn-action rest" style="border-color: var(--rest-color); color: var(--rest-color);" data-action="open-rest-modal" data-id="${sheetId}" data-name="${charName}"><i class="fas fa-bed"></i> Descanso</button>
                                <button class="btn-action edit" data-action="send-message" data-id="${sheetId}" data-name="${charName}"><i class="fas fa-paper-plane"></i> Mensagem</button>
                                <button class="btn-action delete" data-action="delete" data-id="${sheetId}" data-email="${sheetData.email}"><i class="fas fa-user-times"></i> Deletar</button>
                            </div>
                        `;
                        // FIM NOVO HTML
                        sheetListContainer.appendChild(sheetCard);
                    });
                }, error => {
                    console.error("Erro ao carregar lista de agentes: ", error);
                    sheetListContainer.innerHTML = '<div class="empty-state">Erro de conexão com a lista de agentes.</div>';
                });
            };
            
            // NOVO: Função para enviar comando de descanso
            const sendRestCommand = async (targetUserId, command) => {
                try {
                    await db.collection('commands').add({
                        targetUserId: targetUserId,
                        command: command,
                        createdAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                    showToast(`Comando de Descanso (${command.replace('-', ' ')}) enviado com sucesso!`);
                    closeModal(restModal);
                } catch (error) {
                    console.error("Erro ao enviar comando de descanso:", error);
                    showToast("Falha ao enviar comando de descanso.", true);
                }
            };
            // FIM NOVO

            const setupLiveRollFeedListener = () => {
                const liveRollFeed = document.getElementById('live-roll-feed');
                if (!liveRollFeed) return;
                db.collection('rolagens_globais').orderBy('timestamp', 'desc').limit(20)
                    .onSnapshot(snapshot => {
                        if (snapshot.empty) { liveRollFeed.innerHTML = '<div class="empty-state">Aguardando rolagens dos agentes...</div>'; return; }
                        liveRollFeed.innerHTML = '';
                        snapshot.docs.forEach(doc => {
                            const rollData = doc.data();
                            const timestamp = rollData.timestamp ? rollData.timestamp.toDate().toLocaleTimeString() : 'agora';
                            const rollHtml = rollData.rollString.replace(/🎲 \d+/g, '<span class="dice-value">$&</span>').replace(/= \d+/g, '<span class="final-total">$&</span>');
                            const rollEntry = document.createElement('div');
                            rollEntry.className = 'dice-history-item';
                            rollEntry.innerHTML = `<div><span class="timestamp">[${timestamp}]</span> <strong>${rollData.characterName}</strong> <span class="result-title">${rollData.rollType}</span></div><div class="roll-string-line">${rollHtml}</div>`;
                            liveRollFeed.appendChild(rollEntry);
                        });
                    }, error => { console.error("Erro no feed de rolagens: ", error); if (liveRollFeed) liveRollFeed.innerHTML = '<div class="empty-state">Erro de conexão com o feed.</div>'; });
            };

            sheetListContainer.addEventListener('click', (e) => {
                const target = e.target.closest('[data-action]'); if (!target) return;
                const { action, id, email, name } = target.dataset;

                if (action === 'load') { 
                    sessionStorage.setItem('sheetToEdit', id); 
                    window.location.href = 'index.html'; 
                } 
                else if (action === 'send-message') { 
                    messageModalTitle.textContent = `Enviar Mensagem para ${name}`; 
                    messageTargetIdInput.value = id; 
                    messageTextInput.value = ''; 
                    openModal(messageModal); 
                }
                else if (action === 'send-money') {
                    moneyModalTitle.textContent = `Gerenciar Dinheiro de ${name}`;
                    moneyTargetIdInput.value = id;
                    moneyAmountInput.value = '';
                    openModal(moneyModal);
                }
                else if (action === 'open-rest-modal') { // NOVO: Abrir modal de descanso
                    restModalTitle.textContent = `Forçar Descanso para ${name}`;
                    restTargetIdInput.value = id;
                    openModal(restModal);
                }
                else if (action === 'send-short-rest') { // NOVO: Enviar comando de descanso curto
                    sendRestCommand(restTargetIdInput.value, 'short-rest');
                }
                else if (action === 'send-long-rest') { // NOVO: Enviar comando de descanso longo
                    sendRestCommand(restTargetIdInput.value, 'long-rest');
                }
                else if (action === 'delete') { 
                    const confirmationMessage = `Você tem certeza que deseja DELETAR PERMANENTEMENTE a ficha do agente "${email}"?\n\nEsta ação não pode ser desfeita.`; 
                    if (confirm(confirmationMessage)) { 
                        db.collection('fichas').doc(id).delete().then(() => { 
                            showToast(`Ficha de "${email}" deletada com sucesso.`); 
                            setTimeout(() => { showToast(`LEMBRETE: Para remover o login, delete "${email}" na aba 'Authentication' do Firebase.`, true); }, 1000); 
                        }).catch(error => { console.error("Erro ao deletar ficha: ", error); showToast("Ocorreu um erro ao deletar a ficha.", true); }); 
                    } 
                }
            });
            
            const handleMoneyTransaction = async (amount, actionVerb) => {
                const targetUserId = moneyTargetIdInput.value;
                const docRef = db.collection('fichas').doc(targetUserId);

                try {
                    await db.runTransaction(async (transaction) => {
                        const doc = await transaction.get(docRef);
                        if (!doc.exists) {
                            throw new Error("A ficha deste agente não foi encontrada.");
                        }
                        
                        const docData = doc.data();
                        const currentMoney = Number(docData.money ?? docData.characterData?.money) || 0;
                        const newMoney = currentMoney + amount;

                        if (newMoney < 0) {
                            throw new Error("O agente não possui essa quantia para ser removida.");
                        }

                        transaction.update(docRef, {
                            'money': newMoney,
                            'characterData.money': firebase.firestore.FieldValue.delete(),
                            'characterData.lastModified': firebase.firestore.FieldValue.serverTimestamp()
                        });
                    });

                    showToast(`$${Math.abs(amount).toFixed(2)} ${actionVerb} com sucesso!`);
                    closeModal(moneyModal);

                } catch (error) {
                    showToast("Erro: " + error.message, true);
                    console.error("Falha na transação de dinheiro:", error);
                }
            };
            
            moneyAddBtn.addEventListener('click', () => {
                const amount = parseFloat(moneyAmountInput.value);
                if (isNaN(amount) || amount <= 0) {
                    showToast("Por favor, insira uma quantia válida.", true);
                    return;
                }
                handleMoneyTransaction(amount, 'adicionados');
            });

            moneyRemoveBtn.addEventListener('click', () => {
                const amount = parseFloat(moneyAmountInput.value);
                if (isNaN(amount) || amount <= 0) {
                    showToast("Por favor, insira uma quantia válida.", true);
                    return;
                }
                handleMoneyTransaction(-amount, 'removidos');
            });

            messageForm.addEventListener('submit', (e) => { e.preventDefault(); const targetUserId = messageTargetIdInput.value; const message = messageTextInput.value.trim(); if (!message) { showToast("A mensagem não pode estar vazia.", true); return; } db.collection('messages').add({ targetUserId: targetUserId, message: message, createdAt: firebase.firestore.FieldValue.serverTimestamp() }).then(() => { showToast("Mensagem enviada com sucesso!"); closeModal(messageModal); }).catch(error => { console.error("Erro ao enviar mensagem:", error); showToast("Falha ao enviar a mensagem.", true); }); });
            
            messageModal.addEventListener('click', (e) => { if (e.target === messageModal || e.target.closest('.close-btn')) { closeModal(messageModal); } });
            moneyModal.addEventListener('click', (e) => { if (e.target === moneyModal || e.target.closest('.close-btn')) { closeModal(moneyModal); } });
            restModal.addEventListener('click', (e) => { if (e.target === restModal || e.target.closest('.close-btn')) { closeModal(restModal); } }); // NOVO: Fechar modal de descanso
            
            logoutBtn.addEventListener('click', () => { firebase.auth().signOut().then(() => { sessionStorage.clear(); window.location.href = 'login.html'; }); });

            setupRealtimeListener();
            setupLiveRollFeedListener();
            setupPresenceListener();

        } else {
            sessionStorage.clear();
            window.location.href = 'login.html';
        }
    });
});