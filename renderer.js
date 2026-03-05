const fs = require('fs');
const path = require('path');
const { ipcRenderer } = require('electron');

let afterImageData = ''; // 用于存储转换后的base64图像数据
let uploadedFileName = ''; // 全局变量，存储文件名
// const comfyUIBaseUrl = 'http://127.0.0.1:8188'; // ComfyUI 上传接口
const comfyUIWebSocketUrl = 'ws://127.0.0.1:8188/ws?client_id=test003';
const comfyUIBaseUrl = ' https://nonimmune-shona-precisely.ngrok-free.dev '; 

// 新增：建筑类型预设参数（覆盖api.json的关键参数）
const buildingPresets = {
    residence: { // 民居：强化对称结构
        positivePromptSuffix: "symmetrical structure, folk residential architecture, neat layout, eave details, traditional Chinese folk house",
        negativePromptSuffix: "asymmetry, messy layout, exaggerated decoration",
        cfg: 6, // 调整CFG参数
        steps: 25 // 调整采样步数
    },
    government: { // 官府：强化规整/威严感
        positivePromptSuffix: "official government building, solemn layout, strict symmetry, grand scale, traditional Chinese official architecture",
        negativePromptSuffix: "casual layout, exaggerated decoration, small scale",
        cfg: 7,
        steps: 22
    },
    palace: { // 皇宫：强化斗拱/飞檐
        positivePromptSuffix: "imperial palace architecture, dougong brackets, flying eaves, golden decoration, grand and magnificent, detailed roof ridges",
        negativePromptSuffix: "simple decoration, low profile, rough details",
        cfg: 8,
        steps: 28,
        sampler_name: "dpmpp_2m_sde" // 更换采样器
    },
    bridge: { // 桥梁：强化曲线轮廓
        positivePromptSuffix: "ancient bridge architecture, smooth curve outline, arch details, stone texture, water reflection, symmetrical bridge piers",
        negativePromptSuffix: "straight lines, rough edges, irregular structure",
        cfg: 5,
        steps: 20,
        denoise: 0.8 // 调整去噪强度
    }
};

document.getElementById('importImage').addEventListener('click', () => {
    ipcRenderer.send('open-file-dialog');
});

document.getElementById('saveImage').addEventListener('click', () => {
    if (!afterImageData) {
        alert('没有转换后的图片可保存！');
        return;
    }

    // 将base64数据发送给主进程保存为图片文件
    ipcRenderer.send('save-base64-image', afterImageData);
});

// **绑定按钮点击事件**
document.getElementById('lineArt').addEventListener('click', () => processImage('线条'));
document.getElementById('anime').addEventListener('click', () => processImage('动漫'));
document.getElementById('sketch').addEventListener('click', () => processImage('素描'));

// **处理图像转换**
async function processImage(style) {
    if (!uploadedFileName) {
        alert('请先导入图片！');
        return;
    }

    console.log(`开始 ${style} 风格化转换...`);

    // 读取对应 JSON 配置
    let filterData = await loadFilterConfig(style);
    if (!filterData) {
        alert(`无法找到 ${style}api.json 配置文件`);
        return;
    }

    // **插入其他操作**
    filterData = performPreProcessing(style, filterData);

    // **调用 ComfyUI 进行风格化转换**
    const response = await applyStyleTransformation(filterData);

    // **插入后续操作**
    if (response && response.prompt_id) {
        performPostProcessing(response.prompt_id);
    } else {
        alert('风格化转换失败，请检查日志！');
    }
}

// **读取 JSON 配置**
async function loadFilterConfig(style) {
    try {
        const response = await ipcRenderer.invoke('get-filter-config', style);
        return response;
    } catch (error) {
        console.error(`加载 ${style} 配置失败:`, error);
        return null;
    }
}

// **前处理操作（可自定义）**
function performPreProcessing(style, filterData) {
    console.log(`执行 ${style} 相关的前处理操作...`);
    // 在这里插入你想在风格化转换前执行的代码
    filterData["29"]["inputs"]["image"] = uploadedFileName

     // 2. 新增：读取选中的建筑类型，注入预设参数
    const buildingType = document.getElementById('buildingType').value;
    if (buildingType && buildingPresets[buildingType]) {
        const preset = buildingPresets[buildingType];
        console.log(`应用 ${buildingType} 建筑类型预设参数`);

        // ① 覆盖正向提示词（追加建筑特征）
        if (preset.positivePromptSuffix) {
            const originalPositive = filterData["3"]["inputs"]["text"].trim();
            filterData["3"]["inputs"]["text"] = `${originalPositive}\n${preset.positivePromptSuffix}\n`;
        }

        // ② 覆盖反向提示词（追加排除特征）
        if (preset.negativePromptSuffix) {
            const originalNegative = filterData["4"]["inputs"]["text"].trim();
            filterData["4"]["inputs"]["text"] = `${originalNegative}\n${preset.negativePromptSuffix}\n`;
        }

        // ③ 覆盖K采样器参数（steps/cfg/采样器等）
        const kSamplerInputs = filterData["13"]["inputs"];
        if (preset.cfg) kSamplerInputs.cfg = preset.cfg;
        if (preset.steps) kSamplerInputs.steps = preset.steps;
        if (preset.sampler_name) kSamplerInputs.sampler_name = preset.sampler_name;
        if (preset.denoise) kSamplerInputs.denoise = preset.denoise;
    }
    return filterData; // 返回修改后的数据
}

// **调用 ComfyUI 进行风格化转换**
async function applyStyleTransformation(filterData) {

    const raw = {
        "client_id": "test003",
        "prompt": filterData
    }

    try {
        const response = await fetch(comfyUIBaseUrl + '/prompt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(raw)
        });

        if (!response.ok) throw new Error(`HTTP 错误: ${response.status}`);

        return await response.json(); // 假设返回的是图片路径
    } catch (error) {
        alert('风格化转换失败:', error);
        return null;
    }
}

// **监听 WebSocket 并获取最终图片**
async function performPostProcessing(promptId) {
    console.log(`监听 WebSocket 任务状态，等待 ${promptId} 完成...`);

    return new Promise((resolve, reject) => {
        const ws = new WebSocket(comfyUIWebSocketUrl);

        ws.onmessage = async (event) => {
            try {
                const data = JSON.parse(event.data);
                if (data.type === "status" && data.data.status.exec_info.queue_remaining === 0) {
                    alert("任务完成，获取历史记录...");
                    ws.close();

                    // 获取生成图片的文件名
                    const filename = await fetchGeneratedFilename(promptId);
                    if (filename) {
                        // 获取 Base64 图片数据
                        const base64Image = await fetchBase64Image(filename);
                        if (base64Image) {
                            updateAfterImage(base64Image);
                            resolve();
                        } else {
                            reject("获取图片失败");
                        }
                    } else {
                        reject("未找到文件名");
                    }
                }
            } catch (error) {
                alert("WebSocket 解析错误:" + error);
                reject(error);
            }
        };

        ws.onerror = (error) => {
            alert("WebSocket 连接错误:" + error);
            reject(error);
        };
    });
}

// **获取生成图片的文件名**
async function fetchGeneratedFilename(promptId) {
    try {
        const response = await fetch(comfyUIBaseUrl + "/history/" + promptId);
        if (!response.ok) throw new Error(`HTTP 错误: ${response.status}`);

        const historyData = await response.json();
        return historyData[promptId]?.outputs?.['14']?.images?.[0]?.filename || null;
    } catch (error) {
        console.log('获取历史记录失败:'+  error);
        return null;
    }
}

// **获取 Base64 图片**
async function fetchBase64Image(filename) {
    try {
        const response = await fetch(`http://127.0.0.1:8188/view?filename=${filename}&type=output`);
        if (!response.ok) throw new Error(`HTTP 错误: ${response.status}`);

        // 读取响应数据为 ArrayBuffer
        const arrayBuffer = await response.arrayBuffer();

        // 转换为 Base64
        const base64String = arrayBufferToBase64(arrayBuffer);

        // 添加 `data:image/png;base64,` 前缀
        return `data:image/png;base64,${base64String}`;
    } catch (error) {
        alert('获取图片失败');
        return null;
    }
}

// ArrayBuffer 转 Base64
function arrayBufferToBase64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

// **更新 `afterImagePreview`**
function updateAfterImage(base64Data) {
    console.log('更新 UI，显示最终图片');
    const afterPreview = document.getElementById('afterImagePreview');
    afterPreview.innerHTML = ''; 

    const img = document.createElement('img');
    img.src = base64Data;
    afterPreview.appendChild(img);

    afterImageData = base64Data;
}

ipcRenderer.on('selected-file', (event, filePath) => {
    if (filePath) {
        const img = document.createElement('img');
        img.src = `file://${filePath}`;
        img.onload = async () => {
            // 显示原图
            const beforePreview = document.getElementById('beforeImagePreview');
            beforePreview.innerHTML = ''; 
            beforePreview.appendChild(img);

            // 上传到 ComfyUI
            await uploadToComfyUI(filePath);

            // 创建灰白图片
            convertToGrayscale(img, filePath);
        };
    }
});


// 上传图片到 ComfyUI
async function uploadToComfyUI(filePath) {
    const formData = createFileFormData(filePath);

    try {
        const response = await fetch(comfyUIBaseUrl + '/upload/image', {
            method: 'POST',
            body: formData
        });

        const data = await response.json();
        if (data.name) {
            uploadedFileName = data.name;
        } else {
            alert('上传失败:' + data);
        }
    } catch (error) {
        alert('上传出错:' + filePath);
    }
}

// 创建 FormData
function createFileFormData(filePath) {
    const formData = new FormData();
    const fileBuffer = fs.readFileSync(filePath);
    const fileBlob = new Blob([fileBuffer], { type: 'image/jpeg' }); // 根据文件类型调整

    // `File` 构造函数在 Electron 渲染进程可用
    const file = new File([fileBlob], path.basename(filePath), { type: 'image/jpeg' });

    formData.append('image', file);
    return formData;
}

// **图片灰白处理**
// function convertToGrayscale(image, filePath) {
//     const canvas = document.createElement('canvas');
//     const ctx = canvas.getContext('2d');

//     canvas.width = image.width;
//     canvas.height = image.height;

//     ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

//     const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
//     const data = imageData.data;

//     // 遍历每个像素，将其转换为灰白
//     for (let i = 0; i < data.length; i += 4) {
//         let avg = (data[i] + data[i + 1] + data[i + 2]) / 3;
//         data[i] = avg;    // R
//         data[i + 1] = avg; // G
//         data[i + 2] = avg; // B
//     }

//     ctx.putImageData(imageData, 0, 0);

//     // 获取转换后的图像数据（base64格式）
//     const base64Data = canvas.toDataURL('image/png');

//     // 更新 `afterImagePreview`
//     const afterPreview = document.getElementById('afterImagePreview');
//     afterPreview.innerHTML = ''; 

//     const grayImg = document.createElement('img');
//     grayImg.src = base64Data;
//     afterPreview.appendChild(grayImg);

//     // 保存转换后的图像数据（base64）
//     afterImageData = base64Data;
// }
