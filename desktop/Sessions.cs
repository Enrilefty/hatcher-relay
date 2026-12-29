using System.Diagnostics;
using System.Text;
using System.Text.Json;

namespace HatcherRelay;

internal record Session(string Key, string Agent, string File, string Title, string? Folder, long Size, DateTime Modified);
internal record Selection(Session Session, string Text, bool Partial);
internal sealed class Sessions(string codexHome, string claudeHome, string? otherHome=null)
{
    internal static Sessions Local()
    {
        string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        string Resolve(string variable, string name) =>
            Environment.GetEnvironmentVariable(variable) is string s && Path.IsPathFullyQualified(s)
                ? s : Path.Combine(home, name);
        return new(Resolve("CODEX_HOME", ".codex"), Resolve("CLAUDE_CONFIG_DIR", ".claude"),home);
    }

    static FileStream Open(string path) => new(path, FileMode.Open, FileAccess.Read,
        FileShare.ReadWrite | FileShare.Delete, 4096, FileOptions.RandomAccess);

    static string Block(FileStream stream, long offset, int bytes)
    {
        stream.Position = offset;
        byte[] buffer = new byte[bytes];
        int n = stream.ReadAtLeast(buffer, bytes, throwOnEndOfStream:false);
        int start = offset == 0 ? 0 : Array.IndexOf(buffer, (byte)10, 0, n) + 1;
        if (offset > 0 && start == 0) return "";
        if (stream.Position < stream.Length && n > 0) n = Array.LastIndexOf(buffer, (byte)10, n-1) + 1;
        return n > start ? Encoding.UTF8.GetString(buffer, start, n-start).TrimStart('\uFEFF') : "";
    }

    static string? Value(JsonElement obj, string key) =>
        obj.ValueKind == JsonValueKind.Object && obj.TryGetProperty(key, out var item) &&
        item.ValueKind == JsonValueKind.String ? item.GetString() : null;

    static Dictionary<string,string> Titles(string path)
    {
        var titles = new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
        try {
            using var stream = Open(path);
            int length = (int)Math.Min(stream.Length, 4_194_304);
            foreach (var line in Block(stream, stream.Length-length, length).Split('\n')) {
                if (line.Length == 0) continue;
                try {
                    using var doc = JsonDocument.Parse(line);
                    var row = doc.RootElement;
                    if (Value(row,"id") is string id && Value(row,"thread_name") is string title)
                        titles[id] = title[..Math.Min(120,title.Length)];
                } catch (JsonException) {}
            }
        } catch (Exception e) when (e is IOException or UnauthorizedAccessException) {}
        return titles;
    }

    // Only Windows drive paths are eligible for automatic launch. Other paths can still be reviewed.
    internal static string? LocalPath(string? path)
    {
        if (path == null) return null;
        if (path.StartsWith(@"\\?\", StringComparison.Ordinal)) path = path[4..];
        if (path.Length < 3 || !char.IsAsciiLetter(path[0]) || path[1] != ':' ||
            path[2] is not ('\\' or '/') || path.Any(char.IsControl)) return null;
        try {
            string full = Path.GetFullPath(path);
            return new DriveInfo(full[..3]).DriveType == DriveType.Fixed ? full : null;
        } catch {return null;}
    }

    static Session? Describe(FileInfo file, string agent, Dictionary<string,string> titles)
    {
        using var stream = Open(file.FullName);
        if (stream.Length == 0) return null;
        string? cwd = null, title = null;
        var id = Path.GetFileNameWithoutExtension(file.Name);
        var length = (int)Math.Min(stream.Length, 131072);
        string header = Block(stream,0,length);
        if (header.Length == 0 && stream.Length > length)
            header = Block(stream,0,(int)Math.Min(stream.Length,1_048_576));
        foreach (var line in header.Split('\n')) {
            if (line.Length == 0) continue;
            try {
                using var doc = JsonDocument.Parse(line);
                var row = doc.RootElement;
                if (agent == "codex") {
                    if (Value(row,"type") != "session_meta" || !row.TryGetProperty("payload",out var p)) continue;
                    if (p.TryGetProperty("source",out var src) && src.ValueKind == JsonValueKind.Object &&
                        src.TryGetProperty("subagent",out _)) return null;
                    cwd = Value(p,"cwd");
                    id = Value(p,"id") ?? id;
                    titles.TryGetValue(id,out title);
                    break;
                }
                if (row.ValueKind != JsonValueKind.Object) continue;
                if (row.TryGetProperty("isSidechain",out var sub) && sub.ValueKind == JsonValueKind.True) return null;
                title ??= Value(row,"customTitle");
                cwd ??= Value(row,"cwd");
                if (cwd != null) break;
            } catch (JsonException) {}
        }
        var folder = LocalPath(cwd);
        string fallback = folder == null ? "Session" : new DirectoryInfo(folder).Name;
        if(folder==null && agent=="cursor")fallback=file.Directory?.Parent?.Name??fallback;
        if(folder==null && agent=="gemini")fallback=file.Directory?.Parent?.Name??fallback;
        if (string.IsNullOrWhiteSpace(title)) title = fallback + " · " + id[^Math.Min(id.Length,8)..];
        return new(Guid.NewGuid().ToString("N"),agent,file.FullName,title,folder,stream.Length,file.LastWriteTimeUtc);
    }

    public List<Session> Scan()
    {
        var all = new List<Session>();
        var titles = Titles(Path.Combine(codexHome,"session_index.jsonl"));
        var sources=new List<(string,string)>{("codex",Path.Combine(codexHome,"sessions")),
                                         ("claude",Path.Combine(claudeHome,"projects"))};
        if(otherHome!=null){
            sources.Add(("cursor",Path.Combine(otherHome,".cursor","projects")));
            sources.Add(("gemini",Path.Combine(otherHome,".gemini","tmp")));
        }
        foreach (var (agent,dir) in sources) {
            if (!Directory.Exists(dir)) continue;
            var options = new EnumerationOptions {
                RecurseSubdirectories = true, MaxRecursionDepth = agent == "claude" ? 1 : 4,
                AttributesToSkip = FileAttributes.ReparsePoint, IgnoreInaccessible = true
            };
            try {
                var files = new DirectoryInfo(dir).EnumerateFiles(agent=="gemini"?"session-*.json*":"*.jsonl",options)
                    .Where(x=>agent!="gemini" || (x.Directory?.Name=="chats" && (x.Extension==".jsonl" || x.Extension==".json"&&x.Length<=16777216)))
                    .Where(x=>agent!="cursor" || x.Directory?.Name=="agent-transcripts" || x.Directory?.Parent?.Name=="agent-transcripts")
                    .Where(x=>x.Directory?.Name!="subagents").OrderByDescending(x=>x.LastWriteTimeUtc).Take(2000);
                foreach (var file in files) {
                    try {
                        var item = Describe(file,agent,titles);
                        if (item != null) all.Add(item);
                    } catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException) {}
                }
            } catch (Exception e) when (e is IOException or UnauthorizedAccessException) {}
        }
        return all.OrderByDescending(x=>x.Modified).ToList();
    }

    internal static Selection Read(Session item)
    {
        if ((File.GetAttributes(item.File) & FileAttributes.ReparsePoint) != 0)
            throw new InvalidOperationException("The selected file changed. Refresh sessions.");
        using var stream = Open(item.File);
        const int head = 2*1024*1024, tail = 14*1024*1024;
        var length = stream.Length;
        bool partial = length > head+tail;
        if (item.Agent=="gemini" && Path.GetExtension(item.File)==".json"){
            if(partial)throw new InvalidOperationException("Use File to import this large Gemini export.");
            return new(item,Block(stream,0,(int)length),false);
        }
        var raw = partial ? Block(stream,0,head) + "\n" + Block(stream,length-tail,tail)
                          : Block(stream,0,(int)length);
        // Keep only message records before crossing the local webview boundary.
        var text = new StringBuilder();
        foreach (var line in raw.Split('\n')) {
            if (line.Length == 0) continue;
            try {
                using var doc = JsonDocument.Parse(line);
                var row = doc.RootElement;
                var kind = Value(row,"type");
                if (item.Agent=="codex") {
                    if (kind is not ("response_item" or "event_msg") || !row.TryGetProperty("payload",out var p)) continue;
                    if (kind=="response_item" && (Value(p,"type")!="message" || Value(p,"role") is not ("assistant" or "user"))) continue;
                    if (kind=="event_msg" && Value(p,"type") is not ("agent_message" or "user_message")) continue;
                } else if (item.Agent=="cursor") {
                    if(Value(row,"role") is not ("user" or "assistant"))continue;
                } else if(item.Agent=="gemini"){
                    if(kind is not ("user" or "gemini"))continue;
                } else if (kind is not ("assistant" or "user")) continue;
                text.AppendLine(line);
            } catch (JsonException) {}
        }
        return new(item,text.ToString(),partial);
    }

    internal static string? Client(string agent)
    {
        if (agent is not ("codex" or "claude" or "gemini" or "opencode" or "cursor")) return null;
        var paths = (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';').ToList();
        paths.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".local","bin"));
        paths.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"npm"));
        foreach (string entry in paths) {
            var dir = LocalPath(entry.Trim('"'));
            if (dir == null) continue;
            var native = Path.Combine(dir,(agent=="cursor"?"cursor-agent":agent)+".exe");
            if (File.Exists(native)) return native;
            if (agent != "codex") continue;
            var npm = Path.Combine(dir,@"node_modules\@openai\codex\node_modules\@openai\codex-win32-x64\vendor\x86_64-pc-windows-msvc\bin\codex.exe");
            if (File.Exists(npm)) return npm;
        }
        return null;
    }

    internal static ProcessStartInfo LaunchInfo(string binary, string folder, string prompt,string target="codex")
    {
        if (string.IsNullOrWhiteSpace(prompt) || prompt.TrimStart().StartsWith('-') ||
            prompt.Length>16000 || prompt.Contains('\0') || prompt.Count(c=>c is '"' or '\\') + prompt.Length + binary.Length > 32000)
            throw new InvalidOperationException("Review the prompt. Start with text and keep it under 16,000 characters.");
        if (!Path.IsPathFullyQualified(binary) || !File.Exists(binary) ||
            LocalPath(folder)==null || !Directory.Exists(folder))
            throw new InvalidOperationException("The project or destination CLI is unavailable.");
        var psi = new ProcessStartInfo(binary) {
            UseShellExecute=false, WorkingDirectory=folder, CreateNoWindow=false
        };
        if(target=="gemini")psi.ArgumentList.Add("--prompt-interactive");
        if(target=="opencode")psi.ArgumentList.Add("--prompt");
        psi.ArgumentList.Add(prompt);
        return psi;
    }
}
