# Sofia Studio

Sofia Studio è un laboratorio di scrittura creativa desktop per Linux. Permette di trasformare appunti, dialoghi, richieste sceniche e idee concettuali in capitoli collegati, mantenendo un archivio locale di personaggi e ambientazioni.

## Funzioni

- Taccuino creativo: idee, dialoghi, scene, svolte narrative, atmosfere e riferimenti.
- Manoscritto a capitoli: genera capitoli da indicazioni dell'autore, collega ogni nuovo capitolo al precedente e richiama il contesto della storia.
- Atlante dei personaggi: ruolo, caratterizzazione, desideri, conflitti, aspetto, voce, relazioni, luoghi, segreti e arco di trasformazione.
- Atlante dei luoghi: descrizioni, atmosfera, storia, dettagli ricorrenti e funzione narrativa.
- Memoria semantica: recupera appunti, capitoli e schede per significato, non soltanto per corrispondenza letterale.
- Backup: esportazione e importazione del progetto in JSON.
- Privacy locale: i dati sono conservati in IndexedDB nel profilo dell'app; la generazione usa Ollama su 127.0.0.1.

## Prerequisiti

- Linux x86_64.
- Node.js 24 o superiore per lo sviluppo.
- Ollama installato e avviato per le funzioni AI.
- RAM consigliata: almeno 8 GB per il modello 4B; 16 GB per 8B; 32 GB o più per 14B. La velocità dipende anche da CPU, GPU e memoria disponibile.

## Installare Ollama

Sofia non incorpora né installa Ollama automaticamente: mostra il collegamento al download ufficiale per Linux.

Download: https://ollama.com/download/linux

Installazione da terminale, secondo le istruzioni ufficiali Ollama:

    curl -fsSL https://ollama.com/install.sh | sh

Dopo l'installazione, avvia il servizio Ollama. Sofia verifica la disponibilità attraverso l'API locale su http://127.0.0.1:11434.

## Modelli suggeriti

Sofia rileva la RAM del dispositivo e propone un modello generativo Qwen 3:

| RAM del sistema | Modello consigliato | Uso |
| --- | --- | --- |
| Meno di 16 GB | qwen3:4b | Modello compatto, adatto a sistemi con risorse limitate |
| 16–29 GB | qwen3:8b | Equilibrio fra qualità narrativa e velocità |
| 30 GB o più | qwen3:14b | Maggiore capacità di elaborazione e resa, con più risorse |

Per la ricerca semantica multilingue è consigliato nomic-embed-text-v2-moe. È un modello distinto da quello di scrittura; in alternativa è disponibile nomic-embed-text, più leggero ma meno specifico per la ricerca multilingue.

Esempi:

    ollama pull qwen3:4b
    ollama pull nomic-embed-text-v2-moe

I modelli si possono scaricare anche dalla schermata Impostazioni di Sofia, quando Ollama è connesso.

## Avvio in sviluppo

Clona il repository e installa le dipendenze:

    git clone https://github.com/ferdinandofiorentino93-svg/Sofia-.git
    cd Sofia-
    npm install

Avvia Vite in un terminale:

    npm run dev

In un secondo terminale avvia la finestra desktop:

    npm start

## Build Linux

    npm run build
    npm run dist:linux

I pacchetti vengono creati nella cartella release:
- Sofia Studio versione x86_64.AppImage
- Sofia Studio versione amd64.deb

La GitHub Action “Build Sofia Studio for Linux” compila AppImage e .deb a ogni push su main e su richiesta manuale, e pubblica i pacchetti come artifact della run.

## Dati e backup

Progetti, idee, capitoli, personaggi, luoghi e indice semantico sono conservati in locale nel profilo dell'applicazione. Usa Impostazioni → Esporta progetto JSON per creare una copia trasferibile. Conserva sempre un backup separato dai dati dell'app.

## Limiti della prima versione

- La generazione richiede un modello Ollama generativo installato.
- La ricerca semantica richiede il modello embedding; in sua assenza Sofia usa una ricerca lessicale di ripiego.
- Le schede generate dall'AI sono bozze da rivedere e approvare: l'autore mantiene il controllo sul canone narrativo.
- La build CI iniziale produce pacchetti Linux x86_64; ARM64 non è ancora incluso.


## Build Android APK

Sofia Studio usa Capacitor 8.7.2 per creare una versione Android dalla stessa interfaccia React. Il target Android supporta Android 7 (API 24) o successivi. La build automatica usa Node.js 24, JDK 21 e Android SDK API 36.

### Build locale

Installa Node.js 24, Android Studio e l'Android SDK (API 36), poi esegui:

    npm install
    npm run build
    npm run android:setup
    node scripts/prepare-android.mjs
    cd android
    ./gradlew assembleDebug

Per ricompilare dopo le modifiche all'app, dalla cartella principale:

    npm run android:debug

Il file installabile viene prodotto in:

    android/app/build/outputs/apk/debug/app-debug.apk

### Build automatica

La GitHub Action **Build Sofia Studio for Android** viene eseguita a ogni push su `main` e manualmente da GitHub Actions. Genera un APK debug firmato con la chiave debug di Gradle e lo pubblica nell'artifact `sofia-studio-android-apk` (conservato per 30 giorni).

L'APK debug è installabile per prove e distribuzione diretta. Per la pubblicazione su Google Play serviranno una build release e una chiave di firma dedicata.

### AI su Android: inferenza interamente sul telefono

La versione APK **non include Ollama e non richiede un PC o un server remoto**. Integra il runtime nativo **LiteRT-LM** e scarica il modello linguistico selezionato nella memoria privata dell'app. Il modello non viene inserito nell'APK, così il pacchetto di installazione resta più leggero.

Al primo avvio, apri **Impostazioni → Modello linguistico**. Sofia legge RAM totale e disponibile, architettura e spazio libero, quindi propone il modello più adatto:

| Profilo rilevato | Modello suggerito | Download |
| --- | --- | ---: |
| Almeno 8 GB di RAM, almeno 3,8 GB disponibili e 4,5 GB di spazio libero | Gemma 4 E2B IT | circa 2,48 GB |
| Telefoni con meno memoria o meno spazio | Qwen3 0.6B | circa 614 MB |

Puoi anche selezionare manualmente il modello. Sofia verifica lo spazio libero prima del download e controlla dimensione e hash SHA-256 del file prima di caricarlo nel motore. Se il backend GPU non è disponibile, prova il backend CPU.

Il primo download richiede una connessione Internet. Dopo il download e il caricamento, generazione, scrittura dei capitoli e sviluppo dei personaggi avvengono localmente sul telefono e possono funzionare offline. La ricerca nella memoria narrativa su Android usa un indice testuale locale; l'indice semantico con embedding resta disponibile nella versione desktop.

I modelli ufficiali provengono dalla raccolta [litert-community su Hugging Face](https://huggingface.co/litert-community).
