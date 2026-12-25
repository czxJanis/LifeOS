Life OS · Windows x64 便携版

请阅读同目录 INSTALL.md 的便携版步骤、AI 配置及备份说明。FEATURES.md 介绍各板块。
完整解压到可写目录。便携包需包含 runtime/node.exe、运行依赖和 client/dist。
运行 Start-LifeOS.cmd 打开应用。已有终端中加 --no-window 可以只启动服务。
Windows 新安装默认使用 %LOCALAPPDATA%\LifeOS\data。安装目录已有 db.json 时兼容旧 data。
升级或迁移前，从原安装运行 Stop-LifeOS.cmd，再按 INSTALL.md 生成并验证备份。
换电脑时请从原安装单独备份并恢复个人档案。手机端需按 INSTALL.md 在使用电脑上完成局域网配置和配对。
可运行 .\runtime\node.exe scripts/manage-data.mjs path 查看当前数据位置。
当前目录如缺少便携运行时，请使用 INSTALL.md 中的源码安装方式。
