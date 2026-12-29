using System.Security.Cryptography;
using System.Text;
namespace HatcherRelay;

// No project paths or transcripts are stored in the filenames.
internal sealed class ProjectNotes(string root)
{
    internal static ProjectNotes Local() => new(Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"HatcherRelay","Notes"));

    string FileName(string folder)
    {
        var path = Sessions.LocalPath(folder) ?? throw new InvalidOperationException("Choose a local project first.");
        var key = Path.TrimEndingDirectorySeparator(path).ToUpperInvariant();
        return Path.Combine(root,Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(key)))+".md");
    }

    internal string Read(string? folder)
    {
        if (folder == null || !Directory.Exists(folder)) return "";
        var file = new FileInfo(FileName(folder));
        if (!file.Exists) return "";
        if ((file.Attributes & FileAttributes.ReparsePoint)!=0 || file.Length>16000)
            throw new InvalidOperationException("Check the saved notes in the Relay data folder.");
        return File.ReadAllText(file.FullName);
    }

    internal void Save(string folder,string text)
    {
        if (!Directory.Exists(folder) || text.Length>4000 || text.Contains('\0'))
            throw new InvalidOperationException("Choose an existing folder and use at most 4,000 characters.");
        var path=FileName(folder);
        if (text=="") { File.Delete(path); return; }
        Directory.CreateDirectory(root);
        var tmp=path+"."+Guid.NewGuid().ToString("N");
        try {
            File.WriteAllText(tmp,text);
            File.Move(tmp,path,true);
        } finally { File.Delete(tmp); }
    }
}
