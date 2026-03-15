const { Client, GatewayIntentBits, SlashCommandBuilder, REST, Routes, PermissionsBitField, EmbedBuilder } = require("discord.js");
const sqlite3 = require("sqlite3").verbose();
const TOKEN = "MTQ4MjI1MDcxMjcyODQ2OTY1Nw.G9T1ZE.ajt_j3IY5OilRAgucXswOuoR5GbhCNwLvrx51Q";
const CLIENT_ID = "1482250712728469657";
const RESELLER_ROLE = "reseller";
const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages]
});

// تحسين اتصال الداتابيز
const db = new sqlite3.Database("./keys.db", (err) => {
    if (err) {
        console.error("❌ Database connection error:", err);
    } else {
        console.log("✅ Database connected successfully");
    }
});

// إعادة إنشاء الجداول بالهيكل الصحيح
db.serialize(() => {
    // نتحقق من وجود الجداول أولاً
    db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='sent_logs'", (err, row) => {
        if (err) {
            console.error("Error checking sent_logs table:", err);
        } else if (!row) {
            // الجدول مش موجود - ننشئه جديد
            console.log("Creating sent_logs table...");
            db.run(`
                CREATE TABLE sent_logs(
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    sender_id TEXT,
                    receiver_id TEXT,
                    key_value TEXT,
                    type TEXT,
                    sent_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `, (err) => {
                if (err) console.error("Error creating sent_logs table:", err);
                else console.log("✅ Sent logs table created with sent_at column");
            });
        } else {
            // الجدول موجود - نتحقق من الأعمدة
            db.all("PRAGMA table_info(sent_logs)", (err, columns) => {
                if (err) {
                    console.error("Error checking sent_logs structure:", err);
                } else {
                    const hasSentAt = columns.some(col => col.name === 'sent_at');
                    if (!hasSentAt) {
                        console.log("⚠️ sent_at column missing. Need to recreate table...");
                        
                        // نسخ البيانات القديمة مؤقتاً
                        db.all("SELECT * FROM sent_logs", (err, oldData) => {
                            if (err) {
                                console.error("Error backing up old data:", err);
                                return;
                            }
                            
                            // حذف الجدول القديم
                            db.run("DROP TABLE sent_logs", (err) => {
                                if (err) {
                                    console.error("Error dropping old table:", err);
                                    return;
                                }
                                
                                // إنشاء الجدول الجديد
                                db.run(`
                                    CREATE TABLE sent_logs(
                                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                                        sender_id TEXT,
                                        receiver_id TEXT,
                                        key_value TEXT,
                                        type TEXT,
                                        sent_at DATETIME DEFAULT CURRENT_TIMESTAMP
                                    )
                                `, (err) => {
                                    if (err) {
                                        console.error("Error creating new sent_logs table:", err);
                                        return;
                                    }
                                    
                                    console.log("✅ New sent_logs table created");
                                    
                                    // إعادة إدراج البيانات القديمة إذا وجدت
                                    if (oldData && oldData.length > 0) {
                                        console.log(`Restoring ${oldData.length} old records...`);
                                        let restored = 0;
                                        oldData.forEach(row => {
                                            db.run(
                                                `INSERT INTO sent_logs(id, sender_id, receiver_id, key_value, type, sent_at) 
                                                 VALUES(?,?,?,?,?, datetime('now'))`,
                                                [row.id, row.sender_id, row.receiver_id, row.key_value, row.type],
                                                function(err) {
                                                    if (!err) restored++;
                                                    if (restored === oldData.length) {
                                                        console.log(`✅ Restored ${restored} records`);
                                                    }
                                                }
                                            );
                                        });
                                    } else {
                                        console.log("✅ No old data to restore");
                                    }
                                });
                            });
                        });
                    } else {
                        console.log("✅ sent_at column already exists");
                    }
                }
            });
        }
    });

    // إنشاء باقي الجداول
    db.run(`
        CREATE TABLE IF NOT EXISTS keys(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            key TEXT UNIQUE,
            type TEXT,
            used INTEGER DEFAULT 0,
            used_by TEXT
        )
    `, (err) => {
        if (err) console.error("Error creating keys table:", err);
        else console.log("✅ Keys table ready");
    });

    db.run(`
        CREATE TABLE IF NOT EXISTS pending(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT,
            key_value TEXT,
            type TEXT
        )
    `, (err) => {
        if (err) console.error("Error creating pending table:", err);
        else console.log("✅ Pending table ready");
    });
});

const commands = [
    new SlashCommandBuilder()
        .setName("help")
        .setDescription("show all commands"),
    new SlashCommandBuilder()
        .setName("tk")
        .setDescription("add keys (supports multiple keys with comma or new line)")
        .addStringOption(o => o.setName("type").setDescription("1day 1week 1month 3month 6month lifetime").setRequired(true))
        .addStringOption(o => o.setName("keys").setDescription("keys separated by comma or new line").setRequired(true)),
    new SlashCommandBuilder()
        .setName("sk")
        .setDescription("send keys from db")
        .addUserOption(o => o.setName("user").setDescription("target user").setRequired(true))
        .addStringOption(o => o.setName("type").setDescription("key type").setRequired(true))
        .addIntegerOption(o => o.setName("amount").setDescription("number of keys").setRequired(true)),
    new SlashCommandBuilder()
        .setName("pk")
        .setDescription("send specific keys")
        .addUserOption(o => o.setName("user").setDescription("target").setRequired(true))
        .addStringOption(o => o.setName("keys").setDescription("keys").setRequired(true)),
    new SlashCommandBuilder()
        .setName("skr")
        .setDescription("store keys for reseller")
        .addUserOption(o => o.setName("user").setDescription("target").setRequired(true))
        .addStringOption(o => o.setName("type").setDescription("key type").setRequired(true))
        .addStringOption(o => o.setName("keys").setDescription("keys (one per line)").setRequired(true)),
    new SlashCommandBuilder()
        .setName("claimkeys")
        .setDescription("reseller receive stored keys"),
    new SlashCommandBuilder()
        .setName("t")
        .setDescription("show keys remaining"),
    new SlashCommandBuilder()
        .setName("resalldash")
        .setDescription("show sent stats with details"),
    new SlashCommandBuilder()
        .setName("resallers")
        .setDescription("reseller check received keys")
        .addUserOption(o => o.setName("user").setDescription("check specific user (admin only)").setRequired(false)),
    new SlashCommandBuilder()
        .setName("cleandb")
        .setDescription("delete keys")
        .addStringOption(o => o.setName("key").setDescription("delete specific key"))
        .addBooleanOption(o => o.setName("all").setDescription("delete all keys")),
    new SlashCommandBuilder()
        .setName("adash")
        .setDescription("admin dashboard - overview of all keys and stats")
].map(c => c.toJSON());

const rest = new REST({ version: "10" }).setToken(TOKEN);
(async () => {
    try {
        await rest.put(
            Routes.applicationCommands(CLIENT_ID),
            { body: commands }
        );
        console.log("✅ Slash commands registered successfully!");
    } catch (error) {
        console.error("❌ Error registering commands:", error);
    }
})();

client.on("ready", () => {
    console.log(`✅ ${client.user.tag} is ready!`);
});

// دالة للتحقق من أن المستخدم Admin
function checkAdmin(member) {
    if (!member) return false;
    
    const hasAdminPerm = member.permissions.has(PermissionsBitField.Flags.Administrator);
    const hasAdminRole = member.roles.cache.some(r => r.name === "Admin" || r.name === "admin" || r.name === "ADMIN");
    const isOwner = member.id === member.guild.ownerId;
    
    return hasAdminPerm || hasAdminRole || isOwner;
}

// دوال مساعدة للـ Database Queries
function queryDB(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => {
            if (err) {
                console.error("❌ Query error:", sql, params, err.message);
                reject(err);
            } else {
                resolve(rows || []);
            }
        });
    });
}

function getDB(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => {
            if (err) {
                console.error("❌ Get error:", sql, params, err.message);
                reject(err);
            } else {
                resolve(row || { total: 0 });
            }
        });
    });
}

function runDB(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function(err) {
            if (err) {
                console.error("❌ Run error:", sql, params, err.message);
                reject(err);
            } else {
                resolve(this);
            }
        });
    });
}

client.on("interactionCreate", async interaction => {
    if (!interaction.isChatInputCommand()) return;
    
    const member = interaction.member;
    const isUserAdmin = checkAdmin(member);

    if (interaction.commandName === "help") {
        const embed = new EmbedBuilder()
            .setColor(0x0099FF)
            .setTitle("📚 COMMANDS LIST")
            .setDescription("Here are all available commands:")
            .addFields(
                {
                    name: "👑 **ADMIN COMMANDS**",
                    value: "`/adash` - Admin dashboard overview\n`/tk` - Add keys (multiple keys supported)\n`/sk` - Send keys from db\n`/pk` - Send specific keys\n`/skr` - Store keys for reseller\n`/t` - Show remaining keys\n`/resalldash` - Show sent stats with time\n`/resallers` - Check any user's received keys\n`/cleandb` - Delete key or all keys",
                    inline: false
                },
                {
                    name: "🛒 **RESELLER COMMANDS**",
                    value: "`/resallers` - Receive stored keys\n`/claimkeys` - Check your received keys ",
                    inline: false
                }
            )
            .setFooter({ text: "Nazmaly System Bot" })
            .setTimestamp();

        await interaction.reply({ embeds: [embed], flags: 64 });
    }

    if (interaction.commandName === "adash") {
        if (!isUserAdmin) {
            return interaction.reply({ 
                content: "❌ This command is only available for users with **Administrator** permission", 
                flags: 64
            });
        }

        try {
            // Get available keys by type
            const availableKeys = await queryDB(`SELECT type, COUNT(*) as count FROM keys WHERE used=0 GROUP BY type`);

            // Get used keys by type
            const usedKeys = await queryDB(`SELECT type, COUNT(*) as count FROM keys WHERE used=1 GROUP BY type`);

            // Get total keys
            const totalKeys = await getDB(`SELECT COUNT(*) as total FROM keys`);

            // Get pending keys for resellers
            const pendingKeys = await queryDB(`SELECT user_id, COUNT(*) as count, type FROM pending GROUP BY user_id, type`);

            // Get total sent keys
            const sentKeys = await getDB(`SELECT COUNT(*) as total FROM sent_logs`);

            // Get unique resellers
            const resellers = await queryDB(`SELECT DISTINCT receiver_id FROM sent_logs`);

            // Calculate totals
            const availableTotal = availableKeys.reduce((sum, r) => sum + (r.count || 0), 0);
            const usedTotal = usedKeys.reduce((sum, r) => sum + (r.count || 0), 0);
            const pendingTotal = pendingKeys.reduce((sum, r) => sum + (r.count || 0), 0);

            // Create main stats embed
            const mainEmbed = new EmbedBuilder()
                .setColor(0x5865F2)
                .setTitle("📊 ADMIN DASHBOARD")
                .setDescription("**Overview of Nazamly System**")
                .addFields(
                    { name: "📦 **TOTAL KEYS**", value: `\`\`\`${totalKeys?.total || 0}\`\`\``, inline: true },
                    { name: "✅ **AVAILABLE KEYS**", value: `\`\`\`${availableTotal}\`\`\``, inline: true },
                    { name: "📤 **SENT KEYS**", value: `\`\`\`${sentKeys?.total || 0}\`\`\``, inline: true },
                    { name: "🔄 **USED KEYS**", value: `\`\`\`${usedTotal}\`\`\``, inline: true },
                    { name: "⏳ **PENDING KEYS**", value: `\`\`\`${pendingTotal}\`\`\``, inline: true },
                    { name: "👥 **TOTAL RESELLERS**", value: `\`\`\`${resellers.length || 0}\`\`\``, inline: true }
                )
                .setFooter({ text: `Requested by ${interaction.user.tag}` })
                .setTimestamp();

            // Create available keys by type embed
            const availableEmbed = new EmbedBuilder()
                .setColor(0x00FF00)
                .setTitle("🔑 **AVAILABLE KEYS BY TYPE**")
                .setDescription(availableKeys.length > 0 
                    ? availableKeys.map(r => `**${r.type}** : \`${r.count}\` keys`).join('\n')
                    : "❌ No keys available")
                .setTimestamp();

            // Create used keys by type embed
            const usedEmbed = new EmbedBuilder()
                .setColor(0xFF0000)
                .setTitle("📤 **SENT KEYS BY TYPE**")
                .setDescription(usedKeys.length > 0 
                    ? usedKeys.map(r => `**${r.type}** : \`${r.count}\` keys`).join('\n')
                    : "❌ No keys sent yet")
                .setTimestamp();

            // Create pending keys embed
            const pendingEmbed = new EmbedBuilder()
                .setColor(0xFFA500)
                .setTitle("⏳ **PENDING KEYS FOR RESELLERS**")
                .setDescription(pendingKeys.length > 0
                    ? pendingKeys.map(r => `**<@${r.user_id}>** - **${r.type}** : \`${r.count}\` keys`).join('\n')
                    : "✅ No pending keys")
                .setTimestamp();

            // Send all embeds
            await interaction.reply({ 
                embeds: [mainEmbed, availableEmbed, usedEmbed, pendingEmbed],
                flags: 64
            });

        } catch (error) {
            console.error("Dashboard error:", error);
            await interaction.reply({ 
                content: "❌ Error loading dashboard. Check console for details.", 
                flags: 64
            });
        }
    }

    if (interaction.commandName === "tk") {
        if (!isUserAdmin) {
            return interaction.reply({ 
                content: "❌ This command is only available for users with **Administrator** permission", 
                flags: 64
            });
        }

        const type = interaction.options.getString("type");
        const keysInput = interaction.options.getString("keys");
        
        // Split keys by comma or new line
        let keys = [];
        if (keysInput.includes(',')) {
            // Split by comma
            keys = keysInput.split(',').map(k => k.trim()).filter(k => k.length > 0);
        } else {
            // Split by new line
            keys = keysInput.split('\n').map(k => k.trim()).filter(k => k.length > 0);
        }
        
        let added = 0;
        let failed = 0;
        let duplicates = [];
        
        for (const k of keys) {
            try {
                const result = await runDB(
                    `INSERT OR IGNORE INTO keys(key,type) VALUES(?,?)`,
                    [k, type]
                );
                if (result.changes > 0) {
                    added++;
                } else {
                    failed++;
                    duplicates.push(k);
                }
            } catch (error) {
                failed++;
            }
        }

        const embed = new EmbedBuilder()
            .setColor(0x00FF00)
            .setTitle("✅ KEYS ADDED")
            .addFields(
                { name: "📌 Type", value: `\`${type}\``, inline: true },
                { name: "✅ Added", value: `\`${added}\` keys`, inline: true },
                { name: "⚠️ Failed/Duplicate", value: `\`${failed}\` keys`, inline: true },
                { name: "📊 Total", value: `\`${keys.length}\` keys`, inline: true }
            )
            .setTimestamp();

        if (duplicates.length > 0) {
            embed.addFields({
                name: "🔁 Duplicate Keys",
                value: `\`\`\`${duplicates.slice(0, 5).join('\n')}${duplicates.length > 5 ? `\n... and ${duplicates.length - 5} more` : ''}\`\`\``
            });
        }

        await interaction.reply({ embeds: [embed] });
    }

    if (interaction.commandName === "sk") {
        if (!isUserAdmin) {
            return interaction.reply({ 
                content: "❌ This command is only available for users with **Administrator** permission", 
                flags: 64
            });
        }

        const user = interaction.options.getUser("user");
        const type = interaction.options.getString("type");
        const amount = interaction.options.getInteger("amount");

        try {
            const rows = await queryDB(
                `SELECT * FROM keys WHERE type=? AND used=0 LIMIT ?`,
                [type, amount]
            );

            if (rows.length === 0) {
                return interaction.reply({ content: "❌ No keys available of this type", flags: 64 });
            }

            let msg = "";
            for (const r of rows) {
                msg += r.key + "\n";
                await runDB(
                    `UPDATE keys SET used=1, used_by=? WHERE id=?`,
                    [user.id, r.id]
                );
                
                // بنحاول نضيف sent_at لو العمود موجود
                try {
                    await runDB(
                        `INSERT INTO sent_logs(sender_id, receiver_id, key_value, type, sent_at) VALUES(?,?,?,?, datetime('now'))`,
                        [interaction.user.id, user.id, r.key, type]
                    );
                } catch (err) {
                    // لو sent_at مش موجود، بنضيف من غيرها
                    await runDB(
                        `INSERT INTO sent_logs(sender_id, receiver_id, key_value, type) VALUES(?,?,?,?)`,
                        [interaction.user.id, user.id, r.key, type]
                    );
                }
            }

            const dmEmbed = new EmbedBuilder()
                .setColor(0x00FF00)
                .setTitle("🔑 YOUR KEYS")
                .setDescription(`\`\`\`${msg}\`\`\``)
                .addFields(
                    { name: "📌 Type", value: `\`${type}\``, inline: true },
                    { name: "📦 Amount", value: `\`${rows.length}\` keys`, inline: true }
                )
                .setFooter({ text: "Nazamly System" })
                .setTimestamp();

            try {
                await user.send({ embeds: [dmEmbed] });
                
                const replyEmbed = new EmbedBuilder()
                    .setColor(0x00FF00)
                    .setTitle("✅ KEYS SENT SUCCESSFULLY")
                    .addFields(
                        { name: "👤 Receiver", value: `${user.tag}`, inline: true },
                        { name: "📌 Type", value: `\`${type}\``, inline: true },
                        { name: "📦 Amount", value: `\`${rows.length}\` keys`, inline: true }
                    )
                    .setTimestamp();

                await interaction.reply({ embeds: [replyEmbed] });
            } catch (error) {
                await interaction.reply({ 
                    content: "❌ Failed to send DM to user. They might have DMs disabled.", 
                    flags: 64
                });
            }
        } catch (error) {
            console.error("SK error:", error);
            await interaction.reply({ 
                content: "❌ Database error occurred", 
                flags: 64
            });
        }
    }

    if (interaction.commandName === "pk") {
        if (!isUserAdmin) {
            return interaction.reply({ 
                content: "❌ This command is only available for users with **Administrator** permission", 
                flags: 64
            });
        }

        const user = interaction.options.getUser("user");
        const keys = interaction.options.getString("keys");

        const dmEmbed = new EmbedBuilder()
            .setColor(0x00FF00)
            .setTitle("🔑 YOUR KEYS")
            .setDescription(`\`\`\`${keys}\`\`\``)
            .setFooter({ text: "Nazamly System" })
            .setTimestamp();

        try {
            await user.send({ embeds: [dmEmbed] });
            
            const replyEmbed = new EmbedBuilder()
                .setColor(0x00FF00)
                .setTitle("✅ KEYS SENT")
                .addFields(
                    { name: "👤 Receiver", value: `${user.tag}`, inline: true },
                    { name: "📦 Amount", value: `\`${keys.split('\n').length}\` keys`, inline: true }
                )
                .setTimestamp();

            await interaction.reply({ embeds: [replyEmbed] });
        } catch (error) {
            await interaction.reply({ 
                content: "❌ Failed to send DM to user", 
                flags: 64
            });
        }
    }

    if (interaction.commandName === "skr") {
        if (!isUserAdmin) {
            return interaction.reply({ 
                content: "❌ This command is only available for users with **Administrator** permission", 
                flags: 64
            });
        }

        const user = interaction.options.getUser("user");
        const type = interaction.options.getString("type");
        const keysInput = interaction.options.getString("keys");
        
        const keys = keysInput.split('\n').map(k => k.trim()).filter(k => k.length > 0);
        
        let stored = 0;
        for (const k of keys) {
            try {
                await runDB(
                    `INSERT INTO pending(user_id, key_value, type) VALUES(?,?,?)`,
                    [user.id, k, type]
                );
                stored++;
            } catch (error) {
                console.error("Error storing key:", error);
            }
        }

        const embed = new EmbedBuilder()
            .setColor(0x00FF00)
            .setTitle("📦 KEYS STORED FOR RESELLER")
            .addFields(
                { name: "👤 Reseller", value: `${user.tag}`, inline: true },
                { name: "📌 Type", value: `\`${type}\``, inline: true },
                { name: "✅ Stored", value: `\`${stored}\` keys`, inline: true },
                { name: "📦 Total", value: `\`${keys.length}\` keys`, inline: true }
            )
            .setTimestamp();

        await interaction.reply({ embeds: [embed] });
    }

    if (interaction.commandName === "claimkeys") {
        const isUserReseller = member.roles.cache.some(r => r.name === RESELLER_ROLE);
        
        if (!isUserReseller) {
            return interaction.reply({ 
                content: `❌ You need the **${RESELLER_ROLE}** role to use this command`, 
                flags: 64
            });
        }

        try {
            const rows = await queryDB(
                `SELECT * FROM pending WHERE user_id=?`,
                [interaction.user.id]
            );

            if (rows.length === 0) {
                return interaction.reply({ content: "❌ No keys available for you", flags: 64 });
            }

            const keysByType = {};
            rows.forEach(r => {
                if (!keysByType[r.type]) keysByType[r.type] = [];
                keysByType[r.type].push(r.key_value);
            });

            const dmEmbed = new EmbedBuilder()
                .setColor(0x00FF00)
                .setTitle("📦 YOUR STORED KEYS")
                .setDescription("Here are all your stored keys:")
                .setTimestamp();

            for (const [type, keys] of Object.entries(keysByType)) {
                dmEmbed.addFields({
                    name: `🔑 ${type} (${keys.length} keys)`,
                    value: `\`\`\`${keys.join('\n')}\`\`\``
                });
            }

            try {
                await interaction.user.send({ embeds: [dmEmbed] });
                
                const replyEmbed = new EmbedBuilder()
                    .setColor(0x00FF00)
                    .setTitle("✅ KEYS SENT")
                    .setDescription(`📬 Check your DM! You received \`${rows.length}\` keys.`)
                    .setTimestamp();

                await interaction.reply({ embeds: [replyEmbed], flags: 64 });
                
                await runDB(`DELETE FROM pending WHERE user_id=?`, [interaction.user.id]);
            } catch (error) {
                await interaction.reply({ 
                    content: "❌ Failed to send DM. Please enable DMs from server members.", 
                    flags: 64
                });
            }
        } catch (error) {
            console.error("claimkeys error:", error);
            await interaction.reply({ 
                content: "❌ Database error occurred", 
                flags: 64
            });
        }
    }

    if (interaction.commandName === "t") {
        if (!isUserAdmin) {
            return interaction.reply({ 
                content: "❌ This command is only available for users with **Administrator** permission", 
                flags: 64
            });
        }

        try {
            const rows = await queryDB(
                `SELECT type, COUNT(*) as c FROM keys WHERE used=0 GROUP BY type`
            );

            const total = rows.reduce((sum, r) => sum + (r.c || 0), 0);
            
            const embed = new EmbedBuilder()
                .setColor(0x0099FF)
                .setTitle("🔑 AVAILABLE KEYS")
                .setDescription(rows.length > 0 
                    ? rows.map(r => `**${r.type}** : \`${r.c}\` keys`).join('\n')
                    : "❌ No keys available")
                .addFields({
                    name: "📦 **TOTAL AVAILABLE**",
                    value: `\`\`\`${total} keys\`\`\``
                })
                .setTimestamp();

            await interaction.reply({ embeds: [embed] });
        } catch (error) {
            console.error("T command error:", error);
            await interaction.reply({ 
                content: "❌ Database error occurred", 
                flags: 64
            });
        }
    }

    if (interaction.commandName === "resallers") {
        const targetUser = interaction.options.getUser("user");
        
        try {
            let userId = interaction.user.id;
            let userName = interaction.user.tag;
            let isAuthorized = false;

            if (targetUser && isUserAdmin) {
                userId = targetUser.id;
                userName = targetUser.tag;
                isAuthorized = true;
            } else if (!targetUser) {
                const isUserReseller = member.roles.cache.some(r => r.name === RESELLER_ROLE);
                if (isUserReseller || isUserAdmin) {
                    isAuthorized = true;
                }
            }

            if (!isAuthorized) {
                return interaction.reply({ 
                    content: "❌ You need to be a **Reseller** or **Admin** to use this command", 
                    flags: 64
                });
            }

            // Get summary by type
            const rows = await queryDB(
                `SELECT type, COUNT(*) as count FROM sent_logs WHERE receiver_id=? GROUP BY type`,
                [userId]
            );

            // Get detailed logs - نحاول نجيب مع sent_at لو موجود
            let detailedLogs = [];
            try {
                detailedLogs = await queryDB(
                    `SELECT key_value, type, sent_at FROM sent_logs WHERE receiver_id=? ORDER BY sent_at DESC LIMIT 10`,
                    [userId]
                );
            } catch (err) {
                // لو sent_at مش موجود، نجيب من غير ترتيب
                detailedLogs = await queryDB(
                    `SELECT key_value, type FROM sent_logs WHERE receiver_id=? LIMIT 10`,
                    [userId]
                );
            }

            const total = rows.reduce((sum, r) => sum + (r.count || 0), 0);
            
            const embed = new EmbedBuilder()
                .setColor(0x0099FF)
                .setTitle(targetUser ? `📊 Received Keys for ${userName}` : "📊 YOUR RECEIVED KEYS")
                .setTimestamp();

            if (total > 0) {
                let description = "";
                rows.forEach(r => {
                    description += `**${r.type}** : \`${r.count}\` keys\n`;
                });
                embed.setDescription(description);
                embed.addFields({ name: "📦 **TOTAL RECEIVED**", value: `\`\`\`${total} keys\`\`\`` });

                if (detailedLogs.length > 0) {
                    let recentText = "";
                    detailedLogs.forEach(log => {
                        if (log.sent_at) {
                            const date = new Date(log.sent_at).toLocaleString('en-US');
                            recentText += `**${log.type}**: \`${log.key_value}\` - ${date}\n`;
                        } else {
                            recentText += `**${log.type}**: \`${log.key_value}\`\n`;
                        }
                    });
                    embed.addFields({ name: "🕐 **Recent Keys (Last 10)**", value: recentText });
                }
            } else {
                embed.setDescription("❌ No keys received yet");
            }

            await interaction.reply({ embeds: [embed], flags: 64 });

        } catch (error) {
            console.error("Resallers error:", error);
            await interaction.reply({ 
                content: "❌ Database error occurred. Please try again.", 
                flags: 64
            });
        }
    }

    if (interaction.commandName === "resalldash") {
        if (!isUserAdmin) {
            return interaction.reply({ 
                content: "❌ This command is only available for users with **Administrator** permission", 
                flags: 64
            });
        }

        try {
            // Get summary by user and type
            const summaryRows = await queryDB(
                `SELECT receiver_id, type, COUNT(*) as count FROM sent_logs GROUP BY receiver_id, type`
            );

            // Get recent sends - نحاول نجيب مع sent_at لو موجود
            let recentSends = [];
            try {
                recentSends = await queryDB(
                    `SELECT sender_id, receiver_id, key_value, type, sent_at FROM sent_logs ORDER BY sent_at DESC LIMIT 15`
                );
            } catch (err) {
                // لو sent_at مش موجود، نجيب من غير ترتيب
                recentSends = await queryDB(
                    `SELECT sender_id, receiver_id, key_value, type FROM sent_logs LIMIT 15`
                );
            }

            const embed = new EmbedBuilder()
                .setColor(0x0099FF)
                .setTitle("📊 SENT KEYS STATISTICS")
                .setTimestamp();

            if (summaryRows.length === 0 && recentSends.length === 0) {
                embed.setDescription("❌ No keys have been sent yet");
            } else {
                // Group by user
                const userStats = {};
                summaryRows.forEach(r => {
                    if (!userStats[r.receiver_id]) {
                        userStats[r.receiver_id] = { total: 0, types: {} };
                    }
                    userStats[r.receiver_id].total += r.count;
                    userStats[r.receiver_id].types[r.type] = (userStats[r.receiver_id].types[r.type] || 0) + r.count;
                });

                // Add summary fields
                if (Object.keys(userStats).length > 0) {
                    Object.entries(userStats).forEach(([userId, stats]) => {
                        let typesText = Object.entries(stats.types)
                            .map(([type, count]) => `**${type}**: ${count}`)
                            .join(' | ');
                        
                        embed.addFields({
                            name: `👤 <@${userId}>`,
                            value: `**Total:** ${stats.total} keys\n**Types:** ${typesText}`,
                            inline: false
                        });
                    });
                }

                // Add recent sends
                if (recentSends.length > 0) {
                    let recentText = "";
                    recentSends.forEach((log, index) => {
                        if (log.sent_at) {
                            const date = new Date(log.sent_at).toLocaleString('en-US');
                            recentText += `**${index + 1}.** <@${log.sender_id}> → <@${log.receiver_id}> | **${log.type}** | \`${log.key_value}\` | ${date}\n`;
                        } else {
                            recentText += `**${index + 1}.** <@${log.sender_id}> → <@${log.receiver_id}> | **${log.type}** | \`${log.key_value}\`\n`;
                        }
                    });
                    embed.addFields({ name: "🕐 **Recent Sends (Last 15)**", value: recentText });
                }
            }

            await interaction.reply({ embeds: [embed] });

        } catch (error) {
            console.error("Resalldash error:", error);
            await interaction.reply({ 
                content: "❌ Database error occurred. Please try again.", 
                flags: 64
            });
        }
    }

    if (interaction.commandName === "cleandb") {
        if (!isUserAdmin) {
            return interaction.reply({ 
                content: "❌ This command is only available for users with **Administrator** permission", 
                flags: 64
            });
        }

        const key = interaction.options.getString("key");
        const all = interaction.options.getBoolean("all");

        if (all) {
            try {
                await runDB(`DELETE FROM keys`);
                
                const embed = new EmbedBuilder()
                    .setColor(0xFF0000)
                    .setTitle("🗑️ DATABASE CLEANED")
                    .setDescription("✅ All keys have been deleted successfully")
                    .setTimestamp();

                await interaction.reply({ embeds: [embed] });
            } catch (err) {
                await interaction.reply({ content: "❌ Database error", flags: 64 });
            }
            return;
        }

        if (key) {
            try {
                const result = await runDB(`DELETE FROM keys WHERE key=?`, [key]);
                
                const embed = new EmbedBuilder()
                    .setColor(0xFFA500)
                    .setTitle("🗑️ KEY DELETED")
                    .setDescription(result.changes > 0 
                        ? `✅ Key \`${key}\` has been deleted`
                        : `❌ Key \`${key}\` not found`)
                    .setTimestamp();

                await interaction.reply({ embeds: [embed] });
            } catch (err) {
                await interaction.reply({ content: "❌ Database error", flags: 64 });
            }
            return;
        }

        await interaction.reply({ 
            content: "❌ Please specify a key or use `all: true`", 
            flags: 64
        });
    }
});

client.login(TOKEN);