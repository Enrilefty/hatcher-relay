using HatcherRelay;
using System.Diagnostics;
using System.Text.Json;
using Microsoft.Web.WebView2.WinForms;

internal static class RelayTests
{
    static void Check(bool ok,string key)
    {
        if(!ok) throw new Exception(key);
        Console.WriteLine("OK "+key);
    }

    [STAThread]
    static int Main(string[] args)
    {
        if(args.Length==1 && args[0]=="--inventory") {
            var rows=Sessions.Local().Scan();
            foreach(var group in rows.GroupBy(r=>r.Agent)) {
                Console.WriteLine($"{group.Key} sessions={group.Count()} withFolder={group.Count(x=>x.Folder!=null)} large={group.Count(x=>x.Size>16777216)} client={Sessions.Client(group.Key)!=null}");
            }
            return 0;
        }
        // The integration fixture's two destination executables are copies of this apphost.
        if (Environment.GetEnvironmentVariable("RELAY_TEST_OUT") is string file && args.Length==1) {
            File.WriteAllText(file,JsonSerializer.Serialize(new{cwd=Environment.CurrentDirectory,prompt=args[0],agent=Path.GetFileNameWithoutExtension(Environment.ProcessPath)}));
            return 0;
        }
        string temp=Directory.CreateTempSubdirectory("relay-test-").FullName;
        try {
            var dir=Directory.CreateDirectory(Path.Combine(temp,"project with spaces")).FullName;
            string codex=Directory.CreateDirectory(Path.Combine(temp,"sessions","2026","12","01")).FullName;
            string claude=Directory.CreateDirectory(Path.Combine(temp,"projects","project")).FullName;
            string agents=Directory.CreateDirectory(Path.Combine(claude,"id","subagents")).FullName;
            var user="Finish export & check \"columns\" | fără duplicare";
            var meta=JsonSerializer.Serialize(new{type="session_meta",payload=new{id="demo",cwd=dir}});
            var text=JsonSerializer.Serialize(new{type="event_msg",payload=new{type="user_message",message=user}});
            var source=Path.Combine(codex,"first.jsonl");
            File.WriteAllText(source,meta+"\n"+text+"\n"+new string('x',18*1024*1024)+"\n"+text+"\n");
            File.WriteAllText(Path.Combine(temp,"session_index.jsonl"),"{\"id\":\"demo\",\"thread_name\":\"Demo project\"}\n");
            File.WriteAllText(Path.Combine(claude,"second.jsonl"),JsonSerializer.Serialize(new{type="user",cwd=dir,message=new{role="user",content=user}}));
            File.WriteAllText(Path.Combine(agents,"side.jsonl"),"{}");
            File.WriteAllText(Path.Combine(codex,"nested.jsonl"),JsonSerializer.Serialize(new{type="session_meta",payload=new{source=new{subagent="test"},cwd=dir}}));
            var index=new Sessions(temp,temp);
            var items=index.Scan();
            Check(items.Count==2,"both agents, no subagents");
            var log=Sessions.Read(items.Single(x=>x.Agent=="codex"));
            Check(log.Partial && log.Text.Split('\n',StringSplitOptions.RemoveEmptyEntries).Length==2,"bounded head and tail");
            Check(log.Session.Title=="Demo project"&&log.Session.Folder==dir,"index title and project");
            Check(Sessions.LocalPath(@"\\example\remote")==null && Sessions.LocalPath("relative")==null,"reject remote and relative projects");
            var binary=Environment.ProcessPath!;
            var launch=Sessions.LaunchInfo(binary,dir,user);
            Check(!launch.UseShellExecute && launch.ArgumentList.Single()==user && launch.WorkingDirectory==dir,"one literal argument without shell");
            foreach(string invalid in new[]{"","  --help",new string('a',16001)}) {
                try {Sessions.LaunchInfo(binary,dir,invalid); throw new Exception("accepted invalid input");}
                catch(InvalidOperationException) {}
            }
            foreach (var target in new[]{"codex","claude"})
                File.Copy(binary,Path.Combine(AppContext.BaseDirectory,target+".exe"),true);
            Environment.SetEnvironmentVariable("PATH",AppContext.BaseDirectory);
            Environment.SetEnvironmentVariable("CODEX_HOME",temp);
            Environment.SetEnvironmentVariable("CLAUDE_CONFIG_DIR",temp);
            Environment.SetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER",Path.Combine(temp,"wv"));
            var result=Path.Combine(temp,"sent.json");
            Environment.SetEnvironmentVariable("RELAY_TEST_OUT",result);
            foreach (var target in new[]{"codex","claude"})
                Check(Sessions.Client(target)==Path.Combine(AppContext.BaseDirectory,target+".exe"),"isolated "+target+" fixture");
            ApplicationConfiguration.Initialize();
            using var form=new RelayWindow();
            var view=(WebView2)form.Controls[0];
            form.ShowInTaskbar=false;
            form.Opacity=0;
            int exit=1;
            form.Shown+=async (_,_)=>{
                try {
                    async Task WaitFor(string expression) {
                        for(var i=0;i<70;i++){
                            if(view.CoreWebView2!=null && await view.CoreWebView2.ExecuteScriptAsync("Boolean("+expression+")")=="true") return;
                            await Task.Delay(100);
                        }
                        if(view.CoreWebView2!=null)
                            Console.WriteLine(await view.CoreWebView2.ExecuteScriptAsync("JSON.stringify([location.href.slice(0,30), document.body?.innerText.slice(0,350),window.chrome?.webview!=null,document.documentElement.dataset.desktop])"));
                        throw new Exception("Timeout at "+expression);
                    }
                    await WaitFor("document.querySelectorAll('.historyRow').length===2");
                    Check(true,"WebView2 native message bridge and discovery");
                    foreach(var target in new[]{"codex","claude"}){
                        var agent=target=="codex"?"claude":"codex";
                        await view.CoreWebView2.ExecuteScriptAsync($"document.getElementById('{agent}').click();document.querySelector('.historyRow').click()");
                        await WaitFor("document.querySelector('#launch:not([hidden]):enabled')");
                        var preview=JsonSerializer.Deserialize<string>(await view.CoreWebView2.ExecuteScriptAsync("document.querySelector('#editor').value"));
                        Check(preview!.Contains(user),"selected session content");
                        await view.CoreWebView2.ExecuteScriptAsync("document.querySelector('#findMessage').value='COLUMNS';document.querySelector('#findMessage').dispatchEvent(new Event('input'));document.querySelector('#selectedOnly').click()");
                        await WaitFor("document.querySelector('#messages mark')?.textContent==='columns'");
                        Check(preview==JsonSerializer.Deserialize<string>(await view.CoreWebView2.ExecuteScriptAsync("document.querySelector('#editor').value")),"filter preserves prompt");
                        await view.CoreWebView2.ExecuteScriptAsync("document.querySelector('#launch').click();document.querySelector('#launch').click()");
                        await WaitFor("document.querySelector('#launch').textContent==='Launch requested'");
                        for (int i=0;i<40&&!File.Exists(result);i++) await Task.Delay(100);
                        using var receipt=JsonDocument.Parse(File.ReadAllText(result));
                        var data=receipt.RootElement;
                        Check(data.GetProperty("prompt").GetString()==preview && data.GetProperty("cwd").GetString()==dir &&
                          data.GetProperty("agent").GetString()==target,"click launches "+target+" with exact preview in selected project");
                        File.Delete(result);
                        await view.CoreWebView2.ExecuteScriptAsync("document.querySelector('#reset').click()");
                    }
                    exit=0;
                } catch(Exception e){Console.Error.WriteLine(e);}
                finally{form.Close();}
            };
            Application.Run(form);
            return exit;
        } finally {
            for(int i=0;i<10;i++){
                try {Directory.Delete(temp,true);break;}
                catch(IOException){Thread.Sleep(200);}
                catch(UnauthorizedAccessException){Thread.Sleep(200);}
            }
        }
    }
}
