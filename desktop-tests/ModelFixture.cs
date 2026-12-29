using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using HatcherRelay;

sealed class ModelFixture(bool remote=false) : HttpMessageHandler
{
    int count;
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req,CancellationToken cancel)
    {
        count++;
        using var input=JsonDocument.Parse(await req.Content!.ReadAsStringAsync(cancel));
        var url=req.RequestUri!.AbsoluteUri;
        if(url!="http://127.0.0.1:11434/api/"+(count==1?"show":"generate"))throw new Exception("URL");
        if(count==1){
            if(input.RootElement.TryGetProperty("prompt",out _))throw new Exception("Preview during model lookup");
            if(remote)return new HttpResponseMessage {Content=JsonContent.Create(new {remote_model="other"})};
            return new HttpResponseMessage {Content=JsonContent.Create(new {details=new {format="gguf"}})};
        }
        if(input.RootElement.GetProperty("prompt").GetString()!="Review CSV")throw new Exception("Wrong preview");
        return new HttpResponseMessage {Content=JsonContent.Create(new {done=true,response="Check CSV"})};
    }
    public static bool Verify()
    {
        var local=new ModelFixture();
        if(LocalModel.Generate("demo:1","Review CSV",local).GetAwaiter().GetResult()!="Check CSV" || local.count!=2)
            throw new Exception("Missing model result");
        var other=new ModelFixture(true);
        try {
            LocalModel.Generate("demo","Review CSV",other).GetAwaiter().GetResult();
            throw new Exception("Remote model accepted");
        } catch(InvalidOperationException) {return other.count==1;}
    }
}
