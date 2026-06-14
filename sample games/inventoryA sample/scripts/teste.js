let recognition = null;
let isListening = false;

export function start(ctx) {
    console.log("Script teste.js started on " + ctx.gameObject.name);

    const SpeechRecognition =
        window.SpeechRecognition || window.webkitSpeechRecognition;

    console.log("SpeechRecognition existe?", !!SpeechRecognition);

    if (!SpeechRecognition) {
        console.error("SpeechRecognition NÃO suportado neste ambiente.");
        createStatus("SpeechRecognition NÃO suportado neste ambiente.");
        return;
    }

    recognition = new SpeechRecognition();
    recognition.lang = "ja-JP";
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onstart = () => {
        isListening = true;
        console.log("Reconhecimento iniciado...");
        setStatus("Ouvindo... fale em japonês");
    };

    recognition.onresult = (event) => {
        const text = event.results[0][0].transcript;
        const confidence = event.results[0][0].confidence;

        console.log("Texto reconhecido:", text);
        console.log("Confiança:", confidence);

        setStatus("Reconhecido: " + text);
    };

    recognition.onerror = (event) => {
        console.error("Erro no reconhecimento:", event.error);
        setStatus("Erro: " + event.error);

        isListening = false;
    };

    recognition.onend = () => {
        console.log("Reconhecimento finalizado.");
        isListening = false;
    };

    createButton();
    createStatus("Pronto. Clique no botão e fale em japonês.");
}

export function update(ctx) {
    // const deltaTime = ctx.time.deltaTime;
}

function createButton() {
    const button = document.createElement("button");
    button.innerText = "Testar voz JA";
    button.style.position = "fixed";
    button.style.top = "20px";
    button.style.left = "20px";
    button.style.zIndex = "99999";
    button.style.fontSize = "20px";
    button.style.padding = "10px 20px";

    button.onclick = () => {
        if (!recognition) {
            console.error("Recognition não inicializado.");
            return;
        }

        if (isListening) {
            console.log("Já está ouvindo.");
            return;
        }

        try {
            recognition.start();
        } catch (err) {
            console.error("Falha ao iniciar recognition:", err);
            setStatus("Falha ao iniciar: " + err.message);
        }
    };

    document.body.appendChild(button);
}

function createStatus(text) {
    const div = document.createElement("div");
    div.id = "speech-test-status";
    div.innerText = text;
    div.style.position = "fixed";
    div.style.top = "80px";
    div.style.left = "20px";
    div.style.zIndex = "99999";
    div.style.background = "rgba(0,0,0,0.8)";
    div.style.color = "white";
    div.style.padding = "12px";
    div.style.fontSize = "18px";
    div.style.maxWidth = "600px";

    document.body.appendChild(div);
}

function setStatus(text) {
    const div = document.getElementById("speech-test-status");

    if (div) {
        div.innerText = text;
    }
}