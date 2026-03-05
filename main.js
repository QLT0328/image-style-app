const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;

app.whenReady().then(() => {
    mainWindow = new BrowserWindow({
        width: 900,
        height: 600,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false
        }
    });

    mainWindow.loadFile('index.html');

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
});

// 打开文件选择对话框
ipcMain.on('open-file-dialog', async (event) => {
    const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['jpg', 'png', 'jpeg'] }]
    });

    if (!result.canceled && result.filePaths.length > 0) {
        event.sender.send('selected-file', result.filePaths[0]);
    }
});

// 保存转换后的图像
ipcMain.on('save-base64-image', async (event, base64Data) => {
    const result = await dialog.showSaveDialog(mainWindow, {
        title: '保存转换后图片',
        defaultPath: path.join(app.getPath('desktop'), 'converted_image.png'),
        filters: [{ name: 'PNG Image', extensions: ['png'] }]
    });

    if (!result.canceled && result.filePath) {
        try {
            // 解码base64数据并转成Buffer
            const buffer = Buffer.from(base64Data.split(',')[1], 'base64');

            // 保存为图片文件
            fs.writeFileSync(result.filePath, buffer);
            console.log('图片保存成功:', result.filePath);
        } catch (err) {
            console.error('图片保存失败:', err);
        }
    }
});

// 读取 JSON 文件
ipcMain.handle('get-filter-config', (event, style) => {
    const filePath = path.join(app.getAppPath(), 'resources', `${style}api.json`);
    if (fs.existsSync(filePath)) {
        return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    }
    return null;
});