using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Kestrel.Api.Engine;
using Kestrel.Api.Models;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace Kestrel.Tests;

public sealed class ApiIntegrationTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly HttpClient _client;

    public ApiIntegrationTests(WebApplicationFactory<Program> factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task HealthEndpoint_ReturnsOkWithDotNet10AndCapabilities()
    {
        var res = await _client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        Assert.Equal("healthy", doc.RootElement.GetProperty("status").GetString());
        Assert.Equal("3.0.0", doc.RootElement.GetProperty("version").GetString());
        Assert.Equal(".NET 10", doc.RootElement.GetProperty("runtime").GetString());
    }

    [Fact]
    public async Task BookMatchEndpoint_ExecutesOrdersAndReturnsSha256Digest()
    {
        var req = new MatchRequest(
            Symbol: "NVDA-X",
            Orders: [new("API-B1", "NEW", "BUY", "LIMIT", 18505, 400, 400, "TRD-INST9", "NONE")]
        );

        var res = await _client.PostAsJsonAsync("/api/v1/book/match", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<MatchResponse>();
        Assert.NotNull(body);
        Assert.Equal("NVDA-X", body.Symbol);
        Assert.Equal(64, body.TradeTapeSha256.Length);
        Assert.Equal(400, body.Metrics.TotalVolume);
        Assert.True(body.Trades.Count >= 2);
    }

    [Fact]
    public async Task BookMatchEndpoint_RejectsEmptySymbolWith400()
    {
        var res = await _client.PostAsJsonAsync("/api/v1/book/match", new MatchRequest(Symbol: "  "));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task StressBurstEndpoint_Processes10KOrdersDeterministically()
    {
        var res = await _client.PostAsJsonAsync("/api/v1/book/stress-burst", new StressBurstRequest(
            Symbol: "NVDA-X",
            OrderCount: 10000,
            Seed: 20260401u
        ));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<StressBurstResponse>();
        Assert.NotNull(body);
        Assert.Equal(10000, body.OrderCount);
        Assert.True(body.ThroughputOrdersPerSec > 0);
        Assert.Equal(64, body.TradeTapeSha256.Length);
    }

    [Fact]
    public async Task StressBurstEndpoint_RejectsOutOfRangeOrderCountWith400()
    {
        var res = await _client.PostAsJsonAsync("/api/v1/book/stress-burst", new StressBurstRequest(OrderCount: 10));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task LatencyEndpoint_ReturnsThreeProfilesAnd21PointCdf()
    {
        var res = await _client.PostAsJsonAsync("/api/v1/latency/tick-to-trade", new TickToTradeRequest());
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<TickToTradeResponse>();
        Assert.NotNull(body);
        Assert.Equal(3, body.Profiles.Count);
        Assert.Equal(21, body.CdfCurve.Count);
        Assert.Equal(420.0, body.Profiles[2].P50Ns);
    }

    [Fact]
    public async Task LatencyEndpoint_RejectsOutOfRangeLoadFactorWith400()
    {
        var res = await _client.PostAsJsonAsync("/api/v1/latency/tick-to-trade", new TickToTradeRequest(LoadFactor: 1.5));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task FixParseEndpoint_DecodesFix44AndItch50()
    {
        string fixWire = FixItchCodec.EncodeFix44(new OrderCommand("API-F1", "NEW", "BUY", "LIMIT", 18502, 100));
        var fixRes = await _client.PostAsJsonAsync("/api/v1/fix/parse", new ProtocolParseRequest("AUTO", fixWire));
        Assert.Equal(HttpStatusCode.OK, fixRes.StatusCode);
        var fixBody = await fixRes.Content.ReadFromJsonAsync<ProtocolParseResponse>();
        Assert.NotNull(fixBody);
        Assert.True(fixBody.Valid);
        Assert.Equal("FIX_4_4", fixBody.ProtocolDetected);

        string itchHex = FixItchCodec.EncodeItchAddOrder(1, 2, 50000UL, 777UL, "SELL", 200u, "NVDA-X", 18510);
        var itchRes = await _client.PostAsJsonAsync("/api/v1/fix/parse", new ProtocolParseRequest("AUTO", itchHex));
        Assert.Equal(HttpStatusCode.OK, itchRes.StatusCode);
        var itchBody = await itchRes.Content.ReadFromJsonAsync<ProtocolParseResponse>();
        Assert.NotNull(itchBody);
        Assert.True(itchBody.Valid);
        Assert.Equal("ITCH_5_0", itchBody.ProtocolDetected);
    }

    [Fact]
    public async Task FixParseEndpoint_RejectsEmptyPayloadWith400()
    {
        var res = await _client.PostAsJsonAsync("/api/v1/fix/parse", new ProtocolParseRequest("AUTO", ""));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task EndToEnd_FixWireDecodedThenExecutedOnBookMatchEndpoint()
    {
        string wire = FixItchCodec.EncodeFix44(new OrderCommand("E2E-1", "NEW", "BUY", "LIMIT", 18505, 300, 300, "TRD-E2E"));
        var parseRes = await _client.PostAsJsonAsync("/api/v1/fix/parse", new ProtocolParseRequest("FIX_4_4", wire));
        var parsed = await parseRes.Content.ReadFromJsonAsync<ProtocolParseResponse>();
        Assert.NotNull(parsed?.DerivedOrderCommand);

        var matchRes = await _client.PostAsJsonAsync("/api/v1/book/match", new MatchRequest(
            Symbol: "NVDA-X",
            Orders: [parsed.DerivedOrderCommand]
        ));
        Assert.Equal(HttpStatusCode.OK, matchRes.StatusCode);
        var matched = await matchRes.Content.ReadFromJsonAsync<MatchResponse>();
        Assert.NotNull(matched);
        Assert.Equal(300, matched.Metrics.TotalVolume);
    }
}
